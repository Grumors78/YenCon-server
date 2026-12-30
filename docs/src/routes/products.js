import { Router } from "express";
import mongoose from "mongoose";
import Product from "../models/Product.js";
import Vendor from "../models/Vendor.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { CATEGORIES, TOWNS, CONDITIONS, PRICE_TYPES, DELIVERY, SUBCATEGORIES } from "../constants.js";
import { config } from "../config.js";
import { ID, isStr, text, optText, images } from "../validate.js";
import { deleteImages } from "../cloudinary.js";
import { notifySavers, naira } from "../notify.js";

const router = Router();
const vendorOnly = [requireAuth, requireRole("vendor")];
const myShop = (req) => Vendor.findOne({ user: req.user._id });
const incomplete = (res) => res.status(403).json({ code: "SHOP_INCOMPLETE", error: "Complete your shop profile (area and full address) before posting or editing products." });

// `current` is the saved product when editing. A new field that isn't sent keeps its saved value.
function parse(body, current) {
  const { title, description, price, category, images: imgs } = body || {};
  const t = text(title, 2, 80), d = optText(description, 1000), im = images(imgs ?? []);
  const pr = typeof price === "number" || isStr(price) ? Number(price) : NaN;
  if (!t) return { error: "Enter a product name (2 to 80 characters)." };
  if (d === null) return { error: "The description is too long (1,000 characters max)." };
  if (!Number.isInteger(pr) || pr < 1 || pr > 1e9) return { error: "Enter a valid price in naira." };
  if (!CATEGORIES.includes(category)) return { error: "Choose a category." };
  if (!im) return { error: "Photos must be uploaded through Yen Con (5 max)." };
  
  const sent = (k) => body[k] !== undefined;
  const extra = {};
  if (sent("subcategory")) {
    if (body.subcategory !== "" && !SUBCATEGORIES[category].includes(body.subcategory)) return { error: "Choose a subcategory from the list." };
    extra.subcategory = body.subcategory;
  } else if (current && current.category !== category) extra.subcategory = "";
  if (sent("brand")) {
    const b = optText(body.brand, 40);
    if (b === null) return { error: "The brand is too long (40 characters max)." };
    extra.brand = b;
  }
  for (const [key, list, label] of [["condition", CONDITIONS, "condition"], ["priceType", PRICE_TYPES, "price type"], ["delivery", DELIVERY, "delivery option"]]) {
    if (!sent(key) || body[key] === "") continue;
    if (!list.includes(body[key])) return { error: `Choose a valid ${label}.` };
    extra[key] = body[key];
  }
  // Marking something sold out (or back in stock) must still work on older listings.
  const stockToggle = current && typeof body.soldOut === "boolean" && body.soldOut !== current.soldOut;
  if (config.requireNewFields && !stockToggle) {
    if (!(extra.condition || current?.condition)) return { error: "Choose the item's condition." };
    if (!(extra.priceType || current?.priceType)) return { error: "Choose a price type." };
    if (!(extra.delivery || current?.delivery)) return { error: "Choose a delivery option." };
    if (d.length < 20) return { error: "Describe the item in at least 20 characters." };
    if (im.length === 0) return { error: "Add at least one photo." };
  }
  return { data: { title: t, description: d, price: pr, category, images: im, ...extra } };
}

// Turns one typed word into a safe, case-insensitive "contains" match (same idea as the admin lists).
const contains = (w) => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

// _id breaks ties, so paging never repeats or skips a product.
const SORTS = new Map([
  ["newest", { createdAt: -1, _id: -1 }],
  ["price_asc", { price: 1, _id: -1 }],
  ["price_desc", { price: -1, _id: -1 }],
]);

// Public listing with search, filters and pagination.
router.get("/", async (req, res, next) => {
  try {
    const q = isStr(req.query.q) ? req.query.q.trim().slice(0, 80) : "";
    const wanted = isStr(req.query.category) ? req.query.category : "";
    const category = CATEGORIES.includes(wanted) ? wanted : null;
    const town = TOWNS.includes(req.query.town) ? req.query.town : null;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(40, Math.max(1, parseInt(req.query.limit) || 20));
    // A category this server does not know matches nothing. (Ignoring it quietly showed every product under the wrong heading.)
    if (wanted && !category) return res.json({ items: [], page, pages: 0, total: 0 });

    const vendorFilter = { suspended: false };
    if (town) vendorFilter.town = town;
    const allIds = await Vendor.distinct("_id", vendorFilter);
    const only = ID.test(String(req.query.vendor || "")) ? String(req.query.vendor) : null;
    const vendorIds = only ? allIds.filter((i) => String(i) === only) : allIds;

    // mongoose.trusted marks operators we wrote ourselves, so the injection guard leaves them alone.
    const filter = { hidden: false, vendor: mongoose.trusted({ $in: vendorIds }) };
    if (category) filter.category = category;
    if (req.query.promoted === "1") filter.promoted = true; // the Ads page
    // Search page filters. Unknown values are ignored.
    if (CONDITIONS.includes(req.query.condition)) filter.condition = req.query.condition;
    if (category && SUBCATEGORIES[category].includes(req.query.subcategory)) filter.subcategory = req.query.subcategory;
    const price = {};
    const min = Number(req.query.minPrice), max = Number(req.query.maxPrice);
    if (min > 0 && Number.isFinite(min)) price.$gte = min;
    if (max > 0 && Number.isFinite(max)) price.$lte = max;
    if (Object.keys(price).length) filter.price = mongoose.trusted(price);
    if (q) {
      // Matches while the visitor is still typing ("sam" finds "Samsung"). Every word must appear in the
      // name or description, in any order, so "phone samsung" finds "Samsung phone".
      filter.$and = q.split(/\s+/).filter(Boolean).slice(0, 5).map((w) => {
        const r = contains(w);
        return { $or: [{ title: r }, { description: r }] };
      });
    }

    const [items, total] = await Promise.all([
      Product.find(filter).sort(SORTS.get(req.query.sort) || SORTS.get("newest")).skip((page - 1) * limit).limit(limit).populate("vendor"),
      Product.countDocuments(filter),
    ]);
    res.json({ items: items.map((p) => p.toPublic()), page, pages: Math.ceil(total / limit), total });
  } catch (err) { next(err); }
});

// How many products each category has, for the Categories page. Counts only what the public can see.
router.get("/counts", async (_req, res, next) => {
  try {
    const vendorIds = await Vendor.distinct("_id", { suspended: false });
    const rows = await Product.aggregate([
      { $match: { hidden: false, vendor: { $in: vendorIds } } },
      { $group: { _id: "$category", n: { $sum: 1 } } },
    ]);
    const counts = {};
    for (const r of rows) if (CATEGORIES.includes(r._id)) counts[r._id] = r.n;
    res.json({ counts });
  } catch (err) { next(err); }
});

// A vendor's own products, including sold-out and hidden ones.
router.get("/mine", ...vendorOnly, async (req, res, next) => {
  try {
    const shop = await myShop(req);
    if (!shop) return res.json({ items: [] });
    const items = await Product.find({ vendor: shop._id }).sort({ createdAt: -1 });
    res.json({ items: items.map((p) => p.toPublic()) });
  } catch (err) { next(err); }
});

router.get("/:id", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return res.status(404).json({ error: "Product not found." });
    const p = await Product.findOne({ _id: req.params.id, hidden: false }).populate("vendor");
    if (!p || !p.vendor || p.vendor.suspended) return res.status(404).json({ error: "Product not found." });
    res.json({ product: p.toPublic() });
  } catch (err) { next(err); }
});

router.post("/", ...vendorOnly, async (req, res, next) => {
  try {
    const shop = await myShop(req);
    if (!shop) return res.status(400).json({ error: "Set up your shop profile first." });
    if (shop.suspended) return res.status(403).json({ error: "This shop is suspended." });
    if (config.requireNewFields && shop.missingFields().length) return incomplete(res);
    const { data, error } = parse(req.body);
    if (error) return res.status(400).json({ error });
    const p = await Product.create({ ...data, vendor: shop._id });
    res.status(201).json({ product: p.toPublic() });
  } catch (err) { next(err); }
});

router.put("/:id", ...vendorOnly, async (req, res, next) => {
  try {
    const shop = await myShop(req);
    if (!shop || !ID.test(req.params.id)) return res.status(404).json({ error: "Product not found." });
    const p = await Product.findOne({ _id: req.params.id, vendor: shop._id }); // owner only
    if (!p) return res.status(404).json({ error: "Product not found." });
    // Marking sold out or back in stock stays allowed, so buyers aren't misled.
    const stockToggle = typeof req.body?.soldOut === "boolean" && req.body.soldOut !== p.soldOut;
    if (config.requireNewFields && !stockToggle && shop.missingFields().length) return incomplete(res);
    const { data, error } = parse(req.body, p);
    if (error) return res.status(400).json({ error });
    const before = [...p.images];
    const was = { price: p.price, soldOut: p.soldOut };
    Object.assign(p, data);
    if (typeof req.body.soldOut === "boolean") p.soldOut = req.body.soldOut;
    await p.save();
    deleteImages(before.filter((u) => !p.images.includes(u))); // photos the seller removed or replaced
    if (!p.hidden) { // tell the people who saved this product
      if (p.price < was.price) notifySavers(p, "Price drop", `${p.title} is now ${naira(p.price)}, down from ${naira(was.price)}.`);
      if (!was.soldOut && p.soldOut) notifySavers(p, "Sold out", `${p.title} is sold out for now.`);
      if (was.soldOut && !p.soldOut) notifySavers(p, "Back in stock", `${p.title} is available again.`);
    }
    res.json({ product: p.toPublic() });
  } catch (err) { next(err); }
});

router.delete("/:id", ...vendorOnly, async (req, res, next) => {
  try {
    const shop = await myShop(req);
    if (!shop || !ID.test(req.params.id)) return res.status(404).json({ error: "Product not found." });
    const gone = await Product.findOneAndDelete({ _id: req.params.id, vendor: shop._id }); // owner only
    if (!gone) return res.status(404).json({ error: "Product not found." });
    deleteImages(gone.images);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

export default router;
