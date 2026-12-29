import "dotenv/config";

const need = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name} in .env`);
  return v;
};

export const config = {
  port: Number(process.env.PORT) || 5000,
  mongoUri: need("MONGODB_URI"),
  jwtSecret: need("JWT_SECRET"),
  jwtExpires: process.env.JWT_EXPIRES || "24h",
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
    apiKey: process.env.CLOUDINARY_API_KEY || "",
    apiSecret: process.env.CLOUDINARY_API_SECRET || "",
  },
  // Password-reset emails. All optional: without them, "Forgot password" says it is unavailable.
  mail: {
    brevoKey: process.env.BREVO_API_KEY || "",
    from: process.env.MAIL_FROM || "",
    fromName: process.env.MAIL_FROM_NAME || "Yen Con",
  },
  // Where new support messages are sent to you, and where users' email replies land. Optional.
  supportInbox: (process.env.SUPPORT_EMAIL || "").trim(),
  appUrl: (process.env.APP_URL || "").trim().replace(/\/+$/, ""), // the main app, e.g. https://yencon.onrender.com
  // Browsers send origins with no trailing slash, in lower case. Clean what was typed in .env to match.
  // Set to "true" only after the new forms are live, so old forms keep saving until then.
  requireNewFields: process.env.REQUIRE_NEW_FIELDS === "true",
  clientOrigins: (process.env.CLIENT_ORIGIN || "").split(",").map((s) => s.trim().replace(/\/+$/, "").toLowerCase()).filter(Boolean),
};

if (config.jwtSecret.length < 32) throw new Error("JWT_SECRET must be at least 32 characters");
