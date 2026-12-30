import crypto from "node:crypto";
import { Router } from "express";
import mongoose from "mongoose";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { notify } from "../notify.js";
import { config } from "../config.js";
import { requireAuth } from "../middleware/auth.js";
import { mailReady, sendMail, resetEmail } from "../mail.js";

const router = Router();
const isStr = (v) => typeof v === "string"; // blocks NoSQL injection via objects like {"$gt": ""}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?\d{10,15}$/;
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

const sign = (user) => jwt.sign({ sub: user._id }, config.jwtSecret, { expiresIn: user.role === "admin" ? "2h" : config.jwtExpires });

// ---- Login lockout: 5 wrong passwords in a row locks that account for 15 minutes ----------------
const LOCK_AFTER = 5;
const LOCK_MINUTES = 15;
const lockedMessage = (until) => {
  const mins = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60000));
  return `Too many wrong passwords. This account is locked for ${mins} more minute${mins === 1 ? "" : "s"}.`;
};

// Counts a wrong password. Returns the unlock time if this one tipped the account into a lock, else null.
async function recordFailedLogin(user) {
  const now = Date.now();
  const stale = !user.lastFailedAt || now - user.lastFailedAt.getTime() > LOCK_MINUTES * 60 * 1000; // old mistakes are forgiven
  const updated = await User.findOneAndUpdate(
    { _id: user._id },
    stale ? { $set: { failedLogins: 1, lastFailedAt: new Date(now) } } : { $inc: { failedLogins: 1 }, $set: { lastFailedAt: new Date(now) } },
    { returnDocument: "after" }
  );
  if (!updated || updated.failedLogins < LOCK_AFTER) return null;
  const until = new Date(now + LOCK_MINUTES * 60 * 1000);
  await User.updateOne({ _id: user._id }, { $set: { lockUntil: until, failedLogins: 0 } });
  return until;
}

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
    const { name, login, password } = req.body || {};
    const id = parseLogin(login);
    if (!isStr(name) || name.trim().length < 2 || name.length > 80) return res.status(400).json({ error: "Enter your full name." });
    if (!id) return res.status(400).json({ error: "Enter a valid email or phone number." });
    if (!isStr(password) || password.length < 8 || password.length > 72) return res.status(400).json({ error: "Password must be 8 to 72 characters." });

    // Everyone starts as a normal member who can buy. Opening a shop (PUT /vendors/me) is what makes someone a seller.
    const user = await User.create({ name: name.trim(), ...id, role: "customer", passwordHash: await bcrypt.hash(password, 12) });
    notify([user._id], { type: "system", title: "Welcome to Yen Con", body: "Save products you like and chat with sellers on WhatsApp to order.", link: "/" });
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

    // Locked: refuse before checking the password, so guessing during a lock gets nowhere (even a right guess).
    if (user?.lockUntil && user.lockUntil.getTime() > Date.now()) return res.status(429).json({ error: lockedMessage(user.lockUntil) });

    // Compare even when no user exists so response time doesn't reveal which accounts exist.
    const ok = await bcrypt.compare(password, hash || DUMMY_HASH);
    if (!user || !hash || !ok) {
      if (user && hash) {
        const until = await recordFailedLogin(user);
        if (until) return res.status(429).json({ error: lockedMessage(until) });
      }
      return bad();
    }
    if (user.suspended) return res.status(403).json({ error: "This account is suspended." });
    if (user.failedLogins || user.lockUntil) {
      await User.updateOne({ _id: user._id }, { $set: { failedLogins: 0 }, $unset: { lockUntil: 1, lastFailedAt: 1 } });
    }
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
    user.failedLogins = 0;
    user.lockUntil = undefined;
    await user.save();
    res.json({ token: sign(user), user: user.toPublic() }); // fresh token so this device stays logged in
  } catch (err) { next(err); }
});

// ---- Forgot password -------------------------------------------------------------------------
const RESET_MINUTES = 30;
const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
const hourly = (limit, message) => rateLimit({ windowMs: 60 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false, message: { error: message } });
const forgotLimiter = hourly(5, "Too many reset requests. Try again in an hour.");
const resetLimiter = hourly(20, "Too many attempts. Try again in an hour.");

async function sendResetLink(email) {
  const user = await User.findOne({ email });
  if (!user || user.suspended) return;
  // A link went out less than 2 minutes ago: don't flood the inbox.
  if (user.resetExpires && user.resetExpires.getTime() - Date.now() > (RESET_MINUTES - 2) * 60 * 1000) return;

  const token = crypto.randomBytes(32).toString("hex");
  await User.updateOne(
    { _id: user._id },
    { $set: { resetTokenHash: sha256(token), resetExpires: new Date(Date.now() + RESET_MINUTES * 60 * 1000) } }
  );
  const mail = resetEmail({ name: user.name, link: `${config.appUrl}/reset-password?token=${token}`, minutes: RESET_MINUTES });
  await sendMail({ to: user.email, ...mail });
}

router.post("/forgot-password", forgotLimiter, (req, res) => {
  if (!mailReady()) return res.status(503).json({ error: "Password reset by email isn't available right now. Please contact the Yen Con team." });
  const id = parseLogin(req.body?.email);
  if (!id?.email) return res.status(400).json({ error: "Enter the email address you signed up with." });
  // Same answer whether or not the account exists, sent before any lookup, so nothing leaks.
  res.json({ ok: true, message: `If an account uses that email, a reset link is on its way. It works for ${RESET_MINUTES} minutes.` });
  sendResetLink(id.email).catch((err) => console.error("Reset email failed:", err.message));
});

router.post("/reset-password", resetLimiter, async (req, res, next) => {
  try {
    const { token, password } = req.body || {};
    const invalid = () => res.status(400).json({ error: "This reset link is invalid or has expired. Ask for a new one." });
    if (!isStr(token) || !/^[a-f0-9]{64}$/.test(token)) return invalid();
    if (!isStr(password) || password.length < 8 || password.length > 72) return res.status(400).json({ error: "Password must be 8 to 72 characters." });

    const user = await User.findOne({ resetTokenHash: sha256(token), resetExpires: mongoose.trusted({ $gt: new Date() }) });
    if (!user) return invalid();

    await User.updateOne(
      { _id: user._id },
      {
        $set: { passwordHash: await bcrypt.hash(password, 12), passwordChangedAt: new Date(), failedLogins: 0 }, // signs out every older login
        $unset: { resetTokenHash: 1, resetExpires: 1, lockUntil: 1, lastFailedAt: 1 }, // the link works once, and it unlocks the account
      }
    );
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.get("/me", requireAuth, (req, res) => res.json({ user: req.user.toPublic() }));

export default router;
