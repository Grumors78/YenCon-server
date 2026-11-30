import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import User from "../models/User.js";
import Vendor from "../models/Vendor.js";
import Product from "../models/Product.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { ID } from "../validate.js";

const router = Router();
// Every route below needs a logged-in, non-suspended admin. The role is checked here on the server.
router.use(requireAuth, requireRole("admin"));

const LIMIT = 200; // newest 200 for now; search and paging can come later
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

router.get("/vendors", async (_req, res, next) => {
  try {
    const list = await Vendor.find().sort({ createdAt: -1 }).limit(LIMIT).populate("user", "name email phone");
    res.json({
      items: list.map((v) => ({
        ...v.toPublic(),
        suspended: v.suspended,
        owner: v.user ? { name: v.user.name, email: v.user.email, phone: v.user.phone } : null,
      })),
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

router.get("/products", async (_req, res, next) => {
  try {
    const list = await Product.find().sort({ createdAt: -1 }).limit(LIMIT).populate("vendor", "shop town");
    res.json({ items: list.map((p) => p.toPublic()) });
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
    const r = await Product.deleteOne({ _id: req.params.id });
    if (!r.deletedCount) return bad(res);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.get("/users", async (_req, res, next) => {
  try {
    const list = await User.find().sort({ createdAt: -1 }).limit(LIMIT);
    res.json({
      items: list.map((u) => ({ ...u.toPublic(), suspended: u.suspended, createdAt: u.createdAt })),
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
    if (shop) {
      await Product.deleteMany({ vendor: shop._id });
      await Vendor.deleteOne({ _id: shop._id });
    }
    await User.deleteOne({ _id: u._id });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

export default router;
