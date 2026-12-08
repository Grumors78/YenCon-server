import { Router } from "express";
import Ticket from "../models/Ticket.js";
import { optionalAuth } from "../middleware/auth.js";
import { SUPPORT_TOPICS } from "../constants.js";
import { text } from "../validate.js";
import { config } from "../config.js";
import { mailReady, sendMail, supportAlertEmail } from "../mail.js";
import { notify } from "../notify.js";

const router = Router();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Anyone can write to support, logged in or not. Logged-in people have their name and email filled in for them.
router.post("/", optionalAuth, async (req, res, next) => {
  try {
    const b = req.body || {};
    if (typeof b.website === "string" && b.website.trim() !== "") return res.status(201).json({ ok: true }); // hidden field only bots fill in

    const name = text(b.name, 2, 80) || req.user?.name || null;
    const email = (typeof b.email === "string" && b.email.trim().toLowerCase()) || req.user?.email || "";
    const subject = text(b.subject, 3, 100);
    const message = text(b.message, 10, 2000);
    if (!name) return res.status(400).json({ error: "Enter your name." });
    if (!EMAIL.test(email) || email.length > 120) return res.status(400).json({ error: "Enter an email address where we can reply." });
    if (!SUPPORT_TOPICS.includes(b.category)) return res.status(400).json({ error: "Choose what this is about." });
    if (!subject) return res.status(400).json({ error: "Add a short subject (3 to 100 characters)." });
    if (!message) return res.status(400).json({ error: "Tell us a bit more (10 to 2000 characters)." });

    const ticket = await Ticket.create({ user: req.user?._id, name, email, category: b.category, subject, message });

    if (req.user) {
      notify([req.user._id], { type: "support", title: "We got your message", body: `We'll reply to ${email} about "${subject}".`, link: "/support" });
    }
    if (mailReady() && config.supportInbox) {
      sendMail({ to: config.supportInbox, replyTo: email, ...supportAlertEmail({ name, email, category: b.category, subject, message }) })
        .catch((err) => console.error("Support alert email failed:", err.message));
    }
    res.status(201).json({ ok: true, id: ticket._id });
  } catch (err) { next(err); }
});

export default router;
