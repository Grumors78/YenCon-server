import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { config } from "../config.js";

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Please log in." });
  try {
    const { sub, iat } = jwt.verify(token, config.jwtSecret);
    // Always re-check the database so suspended users lose access immediately.
    const user = await User.findById(sub);
    if (!user || user.suspended) return res.status(401).json({ error: "Please log in." });
    // A password change or reset signs out every older login.
    if (user.passwordChangedAt && iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
      return res.status(401).json({ error: "Please log in." });
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: "Please log in." });
  }
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: "Not allowed." });
