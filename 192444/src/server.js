import mongoose from "mongoose";
import app from "./app.js";
import { config } from "./config.js";
import { fixOldData } from "./migrate.js";
import { catchUpVerified } from "./verification.js";

mongoose.set("sanitizeFilter", true); // extra guard against NoSQL injection

await mongoose.connect(config.mongoUri);
console.log("MongoDB connected");
await fixOldData().catch((err) => console.error("Data fix skipped:", err.message)); // never stops the server from starting
app.listen(config.port, () => console.log(`Yen Con API running on port ${config.port}`));
catchUpVerified().catch((err) => console.error("Verification catch-up skipped:", err.message)); // runs in the background
