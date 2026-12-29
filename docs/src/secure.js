import crypto from "node:crypto";

// AES-256-GCM for private fields. DATA_KEY: any random text of 32+ characters. Never change or lose it.
const secret = process.env.DATA_KEY || "";
if (secret && secret.length < 32) throw new Error("DATA_KEY must be at least 32 characters");
const key = secret ? crypto.createHash("sha256").update(secret).digest() : null;
if (!key) console.warn("DATA_KEY not set: private fields are saved unencrypted.");

export function encrypt(value) {
  if (!key || !value || value.startsWith("enc:")) return value;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(value, "utf8"), c.final()]);
  return "enc:" + Buffer.concat([iv, c.getAuthTag(), data]).toString("base64");
}

export function decrypt(value) {
  if (!key || !value?.startsWith("enc:")) return value; // older plain values still read fine
  const b = Buffer.from(value.slice(4), "base64");
  const d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}
