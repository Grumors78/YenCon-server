import { Router } from "express";
import Vendor from "../models/Vendor.js";
import User from "../models/User.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { TOWNS } from "../constants.js";
import { config } from "../config.js";
import { ID, text, optText, phone, images } from "../validate.js";
import { deleteImages } from "../cloudinary.js";
import { notify } from "../notify.js";

const router = Router();
// Any signed-in member can open a shop. Admins can't.
const members = [requireAuth, requireRole("customer", "vendor")];

router.get("/me", ...members, async (req, res, next) => {
  try {
    const v = await Vendor.findOne({ user: req.user._id });
    res.json({ vendor: v ? v.toOwner() : null });
  } catch (err) { next(err); }
});

router.put("/me", ...members, async (req, res, next) => {
  try {
    const { shop, description, town, whatsapp, logo } = req.body || {};
    const s = text(shop, 2, 60), d = optText(description, 300), w = phone(whatsapp);
    if (!s) return res.status(400).json({ error: "Enter your shop name (2 to 60 characters)." });
    if (d === null) return res.status(400).json({ error: "The shop description is too long (300 characters max)." });
    if (!TOWNS.includes(town)) return res.status(400).json({ error: "Choose your town." });
    if (!w) return res.status(400).json({ error: "Enter a valid WhatsApp number." });
    if (logo && !images([logo], 1)) return res.status(400).json({ error: "The logo must be uploaded through Yen Con." });

    const existing = await Vendor.findOne({ user: req.user._id });
    if (existing?.suspended) return res.status(403).json({ error: "This shop is suspended." });

    // New fields: a field that isn't sent keeps its saved value, so older forms can't wipe it.
    const sent = (k) => req.body?.[k] !== undefined;
    const extra = {};
    for (const [key, max, label] of [["area", 100, "area or landmark"], ["address", 200, "address"]]) {
      if (sent(key)) {
        const value = optText(req.body[key], max);
        if (value === null) return res.status(400).json({ error: `Your ${label} is too long (${max} characters max).` });
        extra[key] = value;
      }
      if (config.requireNewFields && !(extra[key] ?? existing?.[key])) return res.status(400).json({ error: `Enter your ${label}.` });
    }
    if (sent("callNumber")) {
      const number = req.body.callNumber === "" ? "" : phone(req.body.callNumber);
      if (number === null) return res.status(400).json({ error: "Enter a valid call number." });
      extra.callNumber = number;
    }
    if (typeof req.body.showCall === "boolean") extra.showCall = req.body.showCall;
    const v = await Vendor.findOneAndUpdate(
      { user: req.user._id },
      { shop: s, description: d, town, whatsapp: w, logo: logo || "", ...extra },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, runValidators: true }
    );
    if (existing?.logo && existing.logo !== (logo || "")) deleteImages([existing.logo]); // the old logo was replaced or removed
    if (!existing) notify([req.user._id], { type: "shop", title: "Your shop is open", body: `${s} is live on Yen Con. Add your first products, and our team will review your shop for the verified badge.`, link: "/dashboard/products/new" });
    // Opening a shop is what turns a member into a seller.
    if (req.user.role === "customer") await User.updateOne({ _id: req.user._id }, { role: "vendor" });
    const user = await User.findById(req.user._id);
    res.json({ vendor: v.toOwner(), user: user.toPublic() });
  } catch (err) { next(err); }
});

// Public shop search: every typed word must appear in the shop name, description, area or town.
router.get("/", async (req, res, next) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 60) : "";
    const filter = { suspended: false, verified: true }; // search lists verified shops only
    if (TOWNS.includes(req.query.town)) filter.town = req.query.town;
    if (q) {
      filter.$and = q.split(/\s+/).slice(0, 5).map((w) => {
        const r = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        return { $or: [{ shop: r }, { description: r }, { area: r }, { town: r }] };
      });
    }
    const list = await Vendor.find(filter).sort({ createdAt: -1 }).limit(10);
    res.json({ vendors: list.map((v) => v.toPublic()) });
  } catch (err) { next(err); }
});

router.get("/:id", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return res.status(404).json({ error: "Shop not found." });
    const v = await Vendor.findOne({ _id: req.params.id, suspended: false });
    if (!v) return res.status(404).json({ error: "Shop not found." });
    res.json({ vendor: v.toPublic() });
  } catch (err) { next(err); }
});

export default router;
