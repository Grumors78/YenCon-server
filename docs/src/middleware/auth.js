import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { config } from "../config.js";

const tokenOf = (req) => {
  const header = req.headers.authorization || "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
};

// The signed-in user for a token, or null when the token is no longer valid.
async function userFromToken(token) {
  const { sub, iat } = jwt.verify(token, config.jwtSecret);
  // Always re-check the database so suspended users lose access immediately.
  const user = await User.findById(sub);
  if (!user || user.suspended) return null;
  // Hard cap on every login, including older long-lived tokens.
  if (Date.now() / 1000 - iat > (user.role === "admin" ? 2 : 24) * 3600) return null;
  // A password change or reset signs out every older login.
  if (user.passwordChangedAt && iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) return null;
  return user;
}

export async function requireAuth(req, res, next) {
  const token = tokenOf(req);
  if (!token) return res.status(401).json({ error: "Please log in." });
  try {
    const user = await userFromToken(token);
    if (!user) return res.status(401).json({ error: "Please log in." });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: "Please log in." });
  }
}

// For pages anyone can use: signed-in people are recognised, everyone else just carries on.
export async function optionalAuth(req, _res, next) {
  const token = tokenOf(req);
  if (token) {
    try { req.user = (await userFromToken(token)) || undefined; } catch { /* treat as a visitor */ }
  }
  next();
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: "Not allowed." });
