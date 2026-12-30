import mongoose from "mongoose";
import Product from "./models/Product.js";
import Vendor from "./models/Vendor.js";
import Notification from "./models/Notification.js";
import { notify } from "./notify.js";
import { config } from "./config.js";

// Small clean-ups of data saved by older versions. Runs at every start and does nothing once the data is fixed.
export async function fixOldData() {
  // The category "Home" is now "Home & living".
  const cat = await Product.updateMany({ category: "Home" }, { $set: { category: "Home & living" } });
  if (cat.modifiedCount) console.log(`Renamed category "Home" to "Home & living" on ${cat.modifiedCount} product(s).`);

  // WhatsApp links need the country code: 0703... becomes 234703...
  const wa = await Vendor.updateMany(
    { whatsapp: /^0\d{10}$/ },
    [{ $set: { whatsapp: { $concat: ["234", { $substrCP: ["$whatsapp", 1, 10] }] } } }],
    { updatePipeline: true }
  );
  if (wa.modifiedCount) console.log(`Fixed the WhatsApp number on ${wa.modifiedCount} shop(s).`);

  // Once the new fields are compulsory, tell sellers with unfinished shops (once each).
  if (!config.requireNewFields) return;
  const title = "Complete your shop profile";
  const owners = await Vendor.distinct("user", { $or: [{ area: mongoose.trusted({ $in: ["", null] }) }, { address: mongoose.trusted({ $in: ["", null] }) }] });
  const told = new Set((await Notification.distinct("user", { title })).map(String));
  const made = await notify(owners.filter((id) => !told.has(String(id))), {
    type: "shop", title, link: "/dashboard/profile",
    body: "Add your area and full address to keep posting and editing products.",
  });
  if (made) console.log(`Asked ${made} seller(s) to complete their shop profile.`);
}
