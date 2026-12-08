import { Router } from "express";
import Notification from "../models/Notification.js";
import { requireAuth } from "../middleware/auth.js";
import { ID } from "../validate.js";

const router = Router();
router.use(requireAuth);

// The latest 50, newest first, plus how many are unread.
router.get("/", async (req, res, next) => {
  try {
    const [list, unread] = await Promise.all([
      Notification.find({ user: req.user._id }).sort({ createdAt: -1, _id: -1 }).limit(50),
      Notification.countDocuments({ user: req.user._id, read: false }),
    ]);
    res.json({ items: list.map((n) => n.toPublic()), unread });
  } catch (err) { next(err); }
});

// Small and cheap: the app asks for this now and then to show the red badge.
router.get("/unread-count", async (req, res, next) => {
  try {
    res.json({ unread: await Notification.countDocuments({ user: req.user._id, read: false }) });
  } catch (err) { next(err); }
});

router.post("/read-all", async (req, res, next) => {
  try {
    await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.patch("/:id/read", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return res.status(404).json({ error: "Not found." });
    await Notification.updateOne({ _id: req.params.id, user: req.user._id }, { read: true }); // own notifications only
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.delete("/", async (req, res, next) => {
  try {
    await Notification.deleteMany({ user: req.user._id });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.delete("/:id", async (req, res, next) => {
  try {
    if (!ID.test(req.params.id)) return res.status(404).json({ error: "Not found." });
    await Notification.deleteOne({ _id: req.params.id, user: req.user._id });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

export default router;
