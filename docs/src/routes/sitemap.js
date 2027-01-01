// /sitemap.xml: tells Google which public pages of the main app exist.
// The main app's robots.txt points here, which is what lets this address list them.
import { Router } from "express";
import mongoose from "mongoose";
import Product from "../models/Product.js";
import Vendor from "../models/Vendor.js";
import { CATEGORIES } from "../constants.js";
import { config } from "../config.js";

const router = Router();
const MAX_SHOPS = 5000;
const MAX_PRODUCTS = 40000; // a sitemap may hold 50,000 addresses at most
const KEEP_MS = 60 * 60 * 1000; // rebuild at most once an hour

let cache = { xml: "", at: 0 };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);

const entry = (path, changed) =>
  `<url><loc>${esc(config.appUrl + path)}</loc>${changed ? `<lastmod>${new Date(changed).toISOString()}</lastmod>` : ""}</url>`;

async function build() {
  const shops = await Vendor.find({ suspended: false }).select("_id updatedAt").lean();
  const products = await Product.find({ hidden: false, vendor: mongoose.trusted({ $in: shops.map((s) => s._id) }) })
    .select("_id updatedAt")
    .sort({ createdAt: -1 })
    .limit(MAX_PRODUCTS)
    .lean();

  const urls = [
    entry("/"),
    entry("/categories"),
    ...CATEGORIES.map((c) => entry(`/category/${encodeURIComponent(c)}`)),
    ...shops.slice(0, MAX_SHOPS).map((s) => entry(`/vendor/${s._id}`, s.updatedAt)),
    ...products.map((p) => entry(`/product/${p._id}`, p.updatedAt)),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

router.get("/", async (_req, res, next) => {
  try {
    if (!config.appUrl) return res.status(503).send("Sitemap is not set up yet.");
    if (!cache.xml || Date.now() - cache.at > KEEP_MS) cache = { xml: await build(), at: Date.now() };
    res.set("Cache-Control", "public, max-age=3600").type("application/xml").send(cache.xml);
  } catch (err) { next(err); }
});

export default router;
