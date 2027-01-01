import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { config } from "./config.js";
import authRoutes from "./routes/auth.js";
import vendorRoutes from "./routes/vendors.js";
import productRoutes from "./routes/products.js";
import uploadRoutes from "./routes/uploads.js";
import adminRoutes from "./routes/admin.js";
import savedRoutes from "./routes/saved.js";
import notificationRoutes from "./routes/notifications.js";
import supportRoutes from "./routes/support.js";
import shareRoutes from "./routes/share.js";
import sitemapRoutes from "./routes/sitemap.js";

const app = express();
app.set("trust proxy", 1); // correct client IPs behind Render, Railway, Vercel
// The front ends live on other addresses, so let browsers read this API's answers.
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

const allowedOrigins = new Set(config.clientOrigins);
if (allowedOrigins.size === 0) console.warn("CLIENT_ORIGIN is empty: every browser request will be blocked. Set it on Render.");
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true); // health checks, curl and server-to-server calls send no origin
      if (allowedOrigins.has(origin.toLowerCase())) return cb(null, true);
      // Not an error: just send no CORS headers. The log line tells you exactly what to add to CLIENT_ORIGIN.
      console.warn(`CORS: blocked ${origin}. If this is one of your sites, add it to CLIENT_ORIGIN.`);
      cb(null, false);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400, // browsers remember the preflight answer for a day
  })
);
app.use(express.json({ limit: "10kb" }));

// Counts login, signup and password attempts only. GET /auth/me runs on every page load and must not use up the allowance.
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, skip: (req) => req.method === "GET", standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Try again in a few minutes." } });

// Home route so the root address answers 200 (scanners and uptime checks need it).
app.get("/", (_req, res) => res.json({ ok: true }));
app.get("/api/health", (_req, res) => res.json({ ok: true }));
// The red-badge check is tiny and the app asks for it now and then, so it doesn't count toward the limit.
const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 400, skip: (req) => req.method === "GET" && req.path === "/notifications/unread-count", standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests. Slow down." } });
const supportLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 6, standardHeaders: true, legacyHeaders: false, message: { error: "You've sent several messages already. Please try again later, or chat with us on WhatsApp." } });
app.use("/api", apiLimiter);
app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/vendors", vendorRoutes);
app.use("/api/products", productRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/saved", savedRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/support", supportLimiter, supportRoutes);
app.use("/s", rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false }), shareRoutes);
app.use("/sitemap.xml", rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: true, legacyHeaders: false }), sitemapRoutes);

app.use((_req, res) => res.status(404).json({ error: "Not found." }));
app.use((err, _req, res, _next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Bad request." });
  if (err.type === "entity.too.large") return res.status(413).json({ error: "Request too large." });
  console.error(err.message);
  res.status(500).json({ error: "Something went wrong." });
});

export default app;
