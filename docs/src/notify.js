import Notification from "./models/Notification.js";
import User from "./models/User.js";

export const naira = (n) => "₦" + Number(n).toLocaleString("en-NG");

// Adds a notification for each user. Best effort: it never throws, so a notification problem can't break the action
// that caused it. Answers how many were created.
export async function notify(userIds, { type = "system", title, body = "", link = "" }) {
  try {
    const ids = [...new Set(userIds.filter(Boolean).map(String))];
    let made = 0;
    for (let i = 0; i < ids.length; i += 1000) {
      const rows = ids.slice(i, i + 1000).map((user) => ({ user, type, title, body, link }));
      made += (await Notification.insertMany(rows, { ordered: false })).length;
    }
    return made;
  } catch (err) {
    console.error("Notification failed:", err.message);
    return 0;
  }
}

// Tells everyone who saved a product that something changed (price drop, sold out, back in stock).
export async function notifySavers(product, title, body) {
  try {
    const savers = await User.find({ saved: product._id, suspended: false }).select("_id").limit(1000).lean();
    await notify(savers.map((u) => u._id), { type: "product", title, body, link: `/product/${product._id}` });
  } catch (err) {
    console.error("Notifying savers failed:", err.message);
  }
}
