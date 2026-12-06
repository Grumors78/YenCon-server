import { Router } from "express";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import User from "../models/User.js";
import Vendor from "../models/Vendor.js";
import Product from "../models/Product.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { ID, isStr } from "../validate.js";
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
    const [users, vendors, pending, products, hidden, suspended] = await Promise.all([
      User.countDocuments(),
      Vendor.countDocuments(),
      Vendor.countDocuments({ verified: false, suspended: false }),
      Product.countDocuments(),
      Product.countDocuments({ hidden: true }),
      Vendor.countDocuments({ suspended: true }),
    ]);
    res.json({ users, vendors, pending, products, hidden, suspended });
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
        ...v.toPublic(),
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
    if (verified !== undefined) v.verified = verified;
    if (suspended !== undefined) v.suspended = suspended;
    await v.save();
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
    const hidden = flag(req.body, "hidden");
    if (hidden !== undefined) p.hidden = hidden;
    const promoted = flag(req.body, "promoted");
    if (promoted !== undefined) p.promoted = promoted;
    await p.save();
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.delete("/products/:id", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return bad(res);
    const gone = await Product.findByIdAndDelete(req.params.id);
    if (!gone) return bad(res);
    deleteImages(gone.images);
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
