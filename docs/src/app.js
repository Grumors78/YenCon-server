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

const app = express();
app.set("trust proxy", 1); // correct client IPs behind Render, Railway, Vercel
app.use(helmet());
app.use(
  cors({
    origin: (origin, cb) => (!origin || config.clientOrigins.includes(origin) ? cb(null, true) : cb(new Error("Blocked by CORS"))),
  })
);
app.use(express.json({ limit: "10kb" }));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Try again in a few minutes." } });

app.get("/api/health", (_req, res) => res.json({ ok: true }));
const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 400, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests. Slow down." } });
app.use("/api", apiLimiter);
app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/vendors", vendorRoutes);
app.use("/api/products", productRoutes);
app.use("/api/uploads", uploadRoutes);
app.use("/api/admin", adminRoutes);

app.use((_req, res) => res.status(404).json({ error: "Not found." }));
app.use((err, _req, res, _next) => {
  console.error(err.message);
  res.status(500).json({ error: "Something went wrong." });
});

export default app;
