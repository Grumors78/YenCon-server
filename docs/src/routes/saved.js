import { Router } from "express";
import mongoose from "mongoose";
import User from "../models/User.js";
import Product from "../models/Product.js";
import { requireAuth } from "../middleware/auth.js";
import { ID } from "../validate.js";

const router = Router();
router.use(requireAuth);
const MAX_SAVED = 200;

// The user's saved product ids, newest first. Products that were deleted or hidden are dropped from the list for good.
async function currentList(userId) {
  const u = await User.findById(userId).select("+saved");
  const stored = u?.saved || [];
  if (stored.length === 0) return [];
  const alive = new Set(
    (await Product.find({ _id: mongoose.trusted({ $in: stored }), hidden: false }).select("_id").lean()).map((p) => String(p._id))
  );
  const keep = stored.filter((id) => alive.has(String(id)));
  if (keep.length !== stored.length) await User.updateOne({ _id: userId }, { $set: { saved: keep } });
  return keep.map(String).reverse();
}

router.get("/", async (req, res, next) => {
  try { res.json({ ids: await currentList(req.user._id) }); } catch (err) { next(err); }
});

// Adds the products a visitor saved before logging in. Existing saves are kept.
router.post("/merge", async (req, res, next) => {
  try {
    const raw = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, MAX_SAVED) : [];
    const ids = [...new Set(raw.filter((id) => typeof id === "string" && ID.test(id)))];
    if (ids.length) {
      const real = (await Product.find({ _id: mongoose.trusted({ $in: ids }), hidden: false }).select("_id").lean()).map((p) => p._id);
      if (real.length) {
        await User.updateOne({ _id: req.user._id }, { $addToSet: { saved: { $each: real } } });
        await User.updateOne({ _id: req.user._id }, { $push: { saved: { $each: [], $slice: -MAX_SAVED } } }); // keep the newest 200
      }
    }
    res.json({ ids: await currentList(req.user._id) });
  } catch (err) { next(err); }
});

router.put("/:id", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return res.status(404).json({ error: "Product not found." });
    if (!(await Product.exists({ _id: req.params.id, hidden: false }))) return res.status(404).json({ error: "Product not found." });
    const u = await User.findById(req.user._id).select("+saved");
    if (!u.saved.some((x) => String(x) === req.params.id) && u.saved.length >= MAX_SAVED) {
      return res.status(400).json({ error: `You can save up to ${MAX_SAVED} products.` });
    }
    await User.updateOne({ _id: req.user._id }, { $addToSet: { saved: req.params.id } });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.delete("/:id", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return res.status(404).json({ error: "Product not found." });
    await User.updateOne({ _id: req.user._id }, { $pull: { saved: req.params.id } });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

export default router;
