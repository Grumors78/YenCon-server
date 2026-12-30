import { Router } from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import User from "../models/User.js";
import Vendor from "../models/Vendor.js";
import Product from "../models/Product.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import Ticket from "../models/Ticket.js";
import { ID, isStr, text } from "../validate.js";
import { config } from "../config.js";
import { mailReady, sendMail, supportReplyEmail } from "../mail.js";
import { notify } from "../notify.js";
import { tellVerified } from "../verification.js";
import { cloudinaryReady, deleteImages } from "../cloudinary.js";
import { findUnusedPhotos, deleteUnusedPhotos } from "../photoCleanup.js";

const router = Router();
// Every route below needs a logged-in, non-suspended admin. The role is checked here on the server.
router.use(requireAuth, requireRole("admin"));

// ---- Search and paging, shared by the three lists -------------------------------------------------
const PAGE_SIZE = 25;
// Turns what the admin typed into a safe, case-insensitive "contains" match.
const contains = (q) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

function listOptions(query, allowedFilters) {
  const q = isStr(query.q) ? query.q.trim().slice(0, 60) : "";
  const filter = allowedFilters.includes(query.filter) ? query.filter : "all";
  const page = Math.max(1, parseInt(query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit) || PAGE_SIZE));
  return { q, filter, page, limit };
}

// Runs one page of a list and answers { items, page, pages, total }.
async function sendPage(res, Model, filter, { page, limit }, { populate, map }) {
  let find = Model.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit);
  if (populate) find = find.populate(...populate);
  const [list, total] = await Promise.all([find, Model.countDocuments(filter)]);
  res.json({ items: list.map(map), page, pages: Math.max(1, Math.ceil(total / limit)), total });
}
const bad = (res, msg = "Not found.") => res.status(404).json({ error: msg });
const flag = (body, key) => (typeof body?.[key] === "boolean" ? body[key] : undefined);

router.get("/stats", async (_req, res, next) => {
  try {
    const [users, vendors, pending, products, hidden, suspended, tickets] = await Promise.all([
      User.countDocuments(),
      Vendor.countDocuments(),
      Vendor.countDocuments({ verified: false, suspended: false }),
      Product.countDocuments(),
      Product.countDocuments({ hidden: true }),
      Vendor.countDocuments({ suspended: true }),
      Ticket.countDocuments({ status: "open" }),
    ]);
    res.json({ users, vendors, pending, products, hidden, suspended, tickets });
  } catch (err) { next(err); }
});

router.get("/vendors", async (req, res, next) => {
  try {
    const opts = listOptions(req.query, ["pending", "verified", "suspended"]);
    const filter = {};
    if (opts.filter === "pending") Object.assign(filter, { verified: false, suspended: false });
    if (opts.filter === "verified") Object.assign(filter, { verified: true, suspended: false });
    if (opts.filter === "suspended") filter.suspended = true;
    if (opts.q) {
      const r = contains(opts.q);
      const owners = await User.distinct("_id", { $or: [{ name: r }, { email: r }, { phone: r }] }); // search by the owner too
      filter.$or = [{ shop: r }, { town: r }, { user: mongoose.trusted({ $in: owners }) }];
    }
    await sendPage(res, Vendor, filter, opts, {
      populate: ["user", "name email phone"],
      map: (v) => ({
        ...v.toOwner(),
        suspended: v.suspended,
        owner: v.user ? { name: v.user.name, email: v.user.email, phone: v.user.phone } : null,
      }),
    });
  } catch (err) { next(err); }
});

router.patch("/vendors/:id", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return bad(res);
    const v = await Vendor.findById(req.params.id);
    if (!v) return bad(res);
    const verified = flag(req.body, "verified"), suspended = flag(req.body, "suspended");
    const was = { verified: v.verified, suspended: v.suspended };
    if (verified !== undefined) v.verified = verified;
    if (suspended !== undefined) v.suspended = suspended;
    await v.save();
    if (v.suspended !== was.suspended) {
      notify([v.user], v.suspended
        ? { type: "shop", title: "Your shop was suspended", body: "Contact support if you think this is a mistake.", link: "/support" }
        : { type: "shop", title: "Your shop is active again", body: "Customers can see your shop and products again.", link: "/dashboard" });
    } else if (v.verified !== was.verified) {
      if (v.verified) tellVerified(v); // not awaited: a mail problem must not block verification
      else notify([v.user], { type: "shop", title: "Verification removed", body: "Your shop no longer shows the verified badge. Contact support to find out why.", link: "/support" });
    }
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.get("/products", async (req, res, next) => {
  try {
    const opts = listOptions(req.query, ["hidden", "promoted"]);
    const filter = {};
    if (opts.filter === "hidden") filter.hidden = true;
    if (opts.filter === "promoted") filter.promoted = true;
    if (opts.q) {
      const r = contains(opts.q);
      const shops = await Vendor.distinct("_id", { shop: r }); // search by shop name too
      filter.$or = [{ title: r }, { category: r }, { vendor: mongoose.trusted({ $in: shops }) }];
    }
    await sendPage(res, Product, filter, opts, { populate: ["vendor", "shop town"], map: (p) => p.toPublic() });
  } catch (err) { next(err); }
});

router.patch("/products/:id", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return bad(res);
    const p = await Product.findById(req.params.id);
    if (!p) return bad(res);
    const was = { hidden: p.hidden, promoted: p.promoted === true };
    const hidden = flag(req.body, "hidden");
    if (hidden !== undefined) p.hidden = hidden;
    const promoted = flag(req.body, "promoted");
    if (promoted !== undefined) p.promoted = promoted;
    await p.save();
    const owner = (await Vendor.findById(p.vendor).select("user"))?.user;
    if (owner && p.hidden !== was.hidden) {
      notify([owner], p.hidden
        ? { type: "product", title: "A product was hidden", body: `"${p.title}" is hidden from customers. Contact support for details.`, link: "/support" }
        : { type: "product", title: "Your product is visible again", body: `"${p.title}" can be seen by customers again.`, link: `/product/${p._id}` });
    }
    if (owner && p.promoted !== was.promoted) {
      notify([owner], p.promoted
        ? { type: "product", title: "Your product is now an ad", body: `"${p.title}" is shown on the Ads page.`, link: `/product/${p._id}` }
        : { type: "product", title: "Ad ended", body: `"${p.title}" is no longer on the Ads page.`, link: `/product/${p._id}` });
    }
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.delete("/products/:id", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return bad(res);
    const gone = await Product.findByIdAndDelete(req.params.id);
    if (!gone) return bad(res);
    deleteImages(gone.images);
    const owner = (await Vendor.findById(gone.vendor).select("user"))?.user;
    if (owner) notify([owner], { type: "product", title: "A product was removed", body: `"${gone.title}" was removed by the Yen Con team. Contact support for details.`, link: "/support" });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.get("/users", async (req, res, next) => {
  try {
    const opts = listOptions(req.query, ["suspended", "locked"]);
    const filter = {};
    if (opts.filter === "suspended") filter.suspended = true;
    if (opts.filter === "locked") filter.lockUntil = mongoose.trusted({ $gt: new Date() });
    if (opts.q) {
      const r = contains(opts.q);
      filter.$or = [{ name: r }, { email: r }, { phone: r }];
    }
    await sendPage(res, User, filter, opts, {
      map: (u) => ({ ...u.toPublic(), suspended: u.suspended, locked: Boolean(u.lockUntil && u.lockUntil.getTime() > Date.now()), createdAt: u.createdAt }),
    });
  } catch (err) { next(err); }
});

router.patch("/users/:id", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return bad(res);
    const u = await User.findById(req.params.id);
    if (!u) return bad(res);
    if (u.role === "admin") return res.status(403).json({ error: "Admin accounts can't be suspended here." });
    const suspended = flag(req.body, "suspended");
    if (suspended !== undefined) u.suspended = suspended;
    if (req.body?.unlock === true) { u.failedLogins = 0; u.lockUntil = undefined; u.lastFailedAt = undefined; } // lift a login lockout
    await u.save();
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// Sets a random temporary password and shows it to the admin once. Share it privately with the user.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no look-alike characters
router.post("/users/:id/reset-password", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return bad(res);
    const u = await User.findById(req.params.id);
    if (!u) return bad(res);
    if (u.role === "admin") return res.status(403).json({ error: "Admin passwords can't be reset here." });
    const tempPassword = Array.from(crypto.randomBytes(10), (b) => ALPHABET[b % ALPHABET.length]).join("");
    u.passwordHash = await bcrypt.hash(tempPassword, 12);
    u.passwordChangedAt = new Date(); // signs the user out everywhere
    u.failedLogins = 0;
    u.lockUntil = undefined;
    await u.save();
    res.set("Cache-Control", "no-store").json({ tempPassword });
  } catch (err) { next(err); }
});

// Permanently deletes an account. A seller's shop and all their products go with it.
router.delete("/users/:id", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return bad(res);
    const u = await User.findById(req.params.id);
    if (!u) return bad(res);
    if (u.role === "admin") return res.status(403).json({ error: "Admin accounts can't be deleted here." });

    const shop = await Vendor.findOne({ user: u._id });
    const photos = [];
    if (shop) {
      const products = await Product.find({ vendor: shop._id }).select("images");
      products.forEach((p) => photos.push(...p.images));
      if (shop.logo) photos.push(shop.logo);
      await Product.deleteMany({ vendor: shop._id });
      await Vendor.deleteOne({ _id: shop._id });
    }
    await User.deleteOne({ _id: u._id });
    deleteImages(photos);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ---- Support tickets. Replies are sent to the person by email. ----------------------------------------------
router.get("/tickets", async (req, res, next) => {
  try {
    const opts = listOptions(req.query, ["open", "answered", "closed"]);
    const filter = {};
    if (opts.filter !== "all") filter.status = opts.filter;
    if (opts.q) {
      const r = contains(opts.q);
      filter.$or = [{ subject: r }, { name: r }, { email: r }];
    }
    await sendPage(res, Ticket, filter, opts, { map: (t) => t.toPublic() });
  } catch (err) { next(err); }
});

router.post("/tickets/:id/reply", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return bad(res);
    const t = await Ticket.findById(req.params.id);
    if (!t) return bad(res);
    const reply = text(req.body?.text, 1, 3000);
    if (!reply) return res.status(400).json({ error: "Write a reply (up to 3000 characters)." });
    if (!mailReady()) return res.status(503).json({ error: "Email isn't set up on the server, so the reply can't be sent." });
    try {
      await sendMail({ to: t.email, replyTo: config.supportInbox || undefined, ...supportReplyEmail({ name: t.name, subject: t.subject, reply, original: t.message }) });
    } catch (err) {
      console.error("Support reply failed:", err.message);
      return res.status(502).json({ error: "The email couldn't be sent. Try again in a moment." });
    }
    t.replies.push({ by: req.user.name, text: reply }); // only recorded once the email really went out
    t.status = "answered";
    await t.save();
    res.json({ ticket: t.toPublic() });
  } catch (err) { next(err); }
});

router.patch("/tickets/:id", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return bad(res);
    if (!["open", "closed"].includes(req.body?.status)) return res.status(400).json({ error: "Bad request." });
    const t = await Ticket.findByIdAndUpdate(req.params.id, { status: req.body.status }, { returnDocument: "after" });
    if (!t) return bad(res);
    res.json({ ticket: t.toPublic() });
  } catch (err) { next(err); }
});

// ---- Announcement: a message from the Yen Con team that lands in every member's notifications ----
router.post("/announcements", async (req, res, next) => {
  try {
    const title = text(req.body?.title, 3, 100), body = text(req.body?.body, 1, 300);
    const link = req.body?.link === undefined || req.body.link === "" ? "" : req.body.link;
    if (!title) return res.status(400).json({ error: "Add a title (3 to 100 characters)." });
    if (!body) return res.status(400).json({ error: "Write the message (up to 300 characters)." });
    // A link may only point inside the app, never to another site.
    if (link && !(isStr(link) && link.length <= 100 && /^\/(?!\/)[A-Za-z0-9/_\-?=&.%]*$/.test(link))) return res.status(400).json({ error: "The link must be a page in the app, like /ads." });
    const ids = (await User.find({ suspended: false }).select("_id").lean()).map((u) => u._id);
    const sent = await notify(ids, { type: "system", title, body, link });
    if (ids.length && sent === 0) return res.status(502).json({ error: "The announcement couldn't be sent. Try again." });
    res.json({ sent });
  } catch (err) { next(err); }
});

// ---- Photo cleanup: photos uploaded to Cloudinary that no product or shop uses (abandoned forms, older ones) ----
// GET only counts them. POST deletes them. Photos from the last 24 hours are always kept.
router.get("/photo-cleanup", async (_req, res, next) => {
  try {
    if (!cloudinaryReady()) return res.status(503).json({ error: "Photo storage isn't set up on the server." });
    const { total, unused } = await findUnusedPhotos();
    res.json({ total, unused: unused.length });
  } catch (err) { next(err); }
});

router.post("/photo-cleanup", async (_req, res, next) => {
  try {
    if (!cloudinaryReady()) return res.status(503).json({ error: "Photo storage isn't set up on the server." });
    res.json({ deleted: await deleteUnusedPhotos() });
  } catch (err) {
    if (/nothing was deleted/.test(err.message)) return res.status(409).json({ error: err.message });
    next(err);
  }
});

export default router;
