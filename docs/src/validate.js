import { config } from "./config.js";

export const isStr = (v) => typeof v === "string";
export const ID = /^[a-f\d]{24}$/i;

// Required text of min..max characters, or null if invalid.
export const text = (v, min, max) => (isStr(v) && v.trim().length >= min && v.trim().length <= max ? v.trim() : null);
// Optional text: "" when empty, null when invalid.
export const optText = (v, max) => (v === undefined || v === "" ? "" : text(v, 1, max));

// Digits only, no "+", country code first (the format wa.me links need), or null.
// Nigerian numbers are often typed the local way (0703...) or with a stray zero (+234 0703...). Both become 234703...
export const phone = (v) => {
  if (!isStr(v)) return null;
  const p = v.replace(/[\s-]/g, "");
  if (!/^\+?\d{10,15}$/.test(p)) return null;
  const digits = p.replace(/^\+/, "");
  if (/^0\d{10}$/.test(digits)) return "234" + digits.slice(1);
  if (/^2340\d{10}$/.test(digits)) return "234" + digits.slice(4);
  return digits;
};

// Only accept image links that came from our own Cloudinary account.
export function images(list, max = 5) {
  if (!Array.isArray(list) || list.length > max) return null;
  if (list.length === 0) return [];
  const { cloudName } = config.cloudinary;
  if (!cloudName) return null;
  const prefix = `https://res.cloudinary.com/${cloudName}/`;
  return list.every((u) => isStr(u) && u.length < 400 && u.startsWith(prefix)) ? list : null;
}
