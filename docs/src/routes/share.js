// Share links: /s/p/:id (product) and /s/v/:id (shop).
// Social apps don't run the React app, so they get a small page with preview tags.
// People who tap the link are sent straight to the main app.
import { Router } from "express";
import Product from "../models/Product.js";
import Vendor from "../models/Vendor.js";
import { ID } from "../validate.js";
import { config } from "../config.js";
import { naira } from "../notify.js";

const router = Router();
const BOTS = /facebookexternalhit|facebot|^whatsapp|twitterbot|telegrambot|linkedinbot|slackbot|discordbot|pinterest|googlebot|bingbot/i;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// A 1200x630 JPEG is what Facebook, WhatsApp and X show best.
const preview = (url) => (url ? url.replace("/upload/", "/upload/c_pad,w_1200,h_630,b_white,q_auto,f_jpg/") : `${config.appUrl}/logo.png`);

function send(req, res, { path, title, description, image }) {
  const target = `${config.appUrl}${path}`;
  res.set("Vary", "User-Agent");
  if (!BOTS.test(req.get("user-agent") || "")) return res.redirect(302, target);
  res.set("Cache-Control", "public, max-age=300").type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta property="og:type" content="website">
<meta property="og:site_name" content="Yen Con">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
</head><body><a href="${esc(target)}">${esc(title)}</a></body></html>`);
}

// Anything missing, hidden or suspended just lands on the app, which shows its own "not found" page.
const fallback = (res, path) => res.redirect(302, `${config.appUrl}${path}`);

router.use((_req, res, next) => (config.appUrl ? next() : res.status(503).send("Sharing is not set up yet.")));

router.get("/p/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!ID.test(id)) return fallback(res, "/");
    const p = await Product.findOne({ _id: id, hidden: false }).populate("vendor");
    if (!p?.vendor || p.vendor.suspended) return fallback(res, `/product/${id}`);
    send(req, res, {
      path: `/product/${id}`,
      title: `${p.title} - ${naira(p.price)}${p.soldOut ? " (Sold out)" : ""}`,
      description: p.description || `Sold by ${p.vendor.shop} in ${p.vendor.town}. Order on Yen Con.`,
      image: preview(p.images[0]),
    });
  } catch (err) { next(err); }
});

router.get("/v/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!ID.test(id)) return fallback(res, "/");
    const v = await Vendor.findOne({ _id: id, suspended: false });
    if (!v) return fallback(res, `/vendor/${id}`);
    send(req, res, {
      path: `/vendor/${id}`,
      title: `${v.shop} on Yen Con`,
      description: v.description || `Shop ${v.shop} in ${v.town} on Yen Con.`,
      image: preview(v.logo),
    });
  } catch (err) { next(err); }
});

export default router;
