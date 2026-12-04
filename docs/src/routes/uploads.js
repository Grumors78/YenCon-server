import { Router } from "express";
import crypto from "node:crypto";
import { config } from "../config.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();

// The browser uploads photos straight to Cloudinary using this one-time signature,
// so your server never handles the image files and your API secret stays private.
router.post("/sign", requireAuth, requireRole("customer", "vendor"), (_req, res) => {
  const { cloudName, apiKey, apiSecret } = config.cloudinary;
  if (!cloudName || !apiKey || !apiSecret) return res.status(503).json({ error: "Photo uploads are not set up yet." });

  const params = { allowed_formats: "jpg,png,webp", folder: "yencon", timestamp: Math.floor(Date.now() / 1000) };
  const toSign = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&");
  const signature = crypto.createHash("sha1").update(toSign + apiSecret).digest("hex");
  res.json({ cloudName, apiKey, signature, ...params });
});

export default router;
