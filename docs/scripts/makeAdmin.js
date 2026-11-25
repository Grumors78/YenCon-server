// Usage: npm run make-admin -- you@example.com   (or a phone number)
// Admins cannot be created from the public signup. Use this on your own machine only.
import mongoose from "mongoose";
import { config } from "../src/config.js";
import User from "../src/models/User.js";

const raw = (process.argv[2] || "").trim();
if (!raw) { console.log("Give the account's email or phone number."); process.exit(1); }

await mongoose.connect(config.mongoUri);
const query = raw.includes("@") ? { email: raw.toLowerCase() } : { phone: raw.replace(/[\s-]/g, "") };
const user = await User.findOne(query);
if (!user) console.log("No account found. Sign up first, then run this again.");
else { user.role = "admin"; await user.save(); console.log(`${user.name} is now an admin.`); }
await mongoose.disconnect();
