import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { config } from "../config.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
const isStr = (v) => typeof v === "string"; // blocks NoSQL injection via objects like {"$gt": ""}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?\d{10,15}$/;
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

const sign = (user) => jwt.sign({ sub: user._id }, config.jwtSecret, { expiresIn: config.jwtExpires });

// Turns "a@b.com" or "0803 123 4567" into a lookup like { email } or { phone }.
function parseLogin(raw) {
  if (!isStr(raw)) return null;
  const v = raw.trim();
  if (v.includes("@")) return EMAIL.test(v) && v.length <= 120 ? { email: v.toLowerCase() } : null;
  const phone = v.replace(/[\s-]/g, "");
  return PHONE.test(phone) ? { phone } : null;
}

router.post("/signup", async (req, res, next) => {
  try {
    const { name, login, password, role } = req.body || {};
    const id = parseLogin(login);
    if (!isStr(name) || name.trim().length < 2 || name.length > 80) return res.status(400).json({ error: "Enter your full name." });
    if (!id) return res.status(400).json({ error: "Enter a valid email or phone number." });
    if (!isStr(password) || password.length < 8 || password.length > 72) return res.status(400).json({ error: "Password must be 8 to 72 characters." });
    if (!["customer", "vendor"].includes(role)) return res.status(400).json({ error: "Choose buyer or seller." });

    const user = await User.create({ name: name.trim(), ...id, role, passwordHash: await bcrypt.hash(password, 12) });
    res.status(201).json({ token: sign(user), user: user.toPublic() });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: "An account with these details already exists." });
    next(err);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const { login, password } = req.body || {};
    const id = parseLogin(login);
    const bad = () => res.status(401).json({ error: "Wrong login details." });
    if (!id || !isStr(password) || password.length > 72) return bad();

    const user = await User.findOne(id).select("+passwordHash");
    const hash = typeof user?.passwordHash === "string" ? user.passwordHash : null;
    if (user && !hash) console.warn("A user record has no passwordHash. Is this database shared with another app?");
    // Compare even when no user exists so response time doesn't reveal which accounts exist.
    const ok = await bcrypt.compare(password, hash || DUMMY_HASH);
    if (!user || !hash || !ok) return bad();
    if (user.suspended) return res.status(403).json({ error: "This account is suspended." });
    res.json({ token: sign(user), user: user.toPublic() });
  } catch (err) {
    next(err);
  }
});

router.post("/change-password", requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!isStr(newPassword) || newPassword.length < 8 || newPassword.length > 72) return res.status(400).json({ error: "New password must be 8 to 72 characters." });
    const user = await User.findById(req.user._id).select("+passwordHash");
    const ok = isStr(currentPassword) && currentPassword.length <= 72 && user?.passwordHash && (await bcrypt.compare(currentPassword, user.passwordHash));
    if (!ok) return res.status(400).json({ error: "Your current password is wrong." });
    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.passwordChangedAt = new Date();
    await user.save();
    res.json({ token: sign(user), user: user.toPublic() }); // fresh token so this device stays logged in
  } catch (err) { next(err); }
});

router.get("/me", requireAuth, (req, res) => res.json({ user: req.user.toPublic() }));

export default router;
