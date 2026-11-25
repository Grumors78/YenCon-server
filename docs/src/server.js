import mongoose from "mongoose";
import app from "./app.js";
import { config } from "./config.js";

mongoose.set("sanitizeFilter", true); // extra guard against NoSQL injection

await mongoose.connect(config.mongoUri);
console.log("MongoDB connected");
app.listen(config.port, () => console.log(`Yen Con API running on port ${config.port}`));
