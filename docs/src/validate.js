import { config } from "./config.js";

export const isStr = (v) => typeof v === "string";
export const ID = /^[a-f\d]{24}$/i;

// Required text of min..max characters, or null if invalid.
export const text = (v, min, max) => (isStr(v) && v.trim().length >= min && v.trim().length <= max ? v.trim() : null);
// Optional text: "" when empty, null when invalid.
export const optText = (v, max) => (v === undefined || v === "" ? "" : text(v, 1, max));

// Digits only, no "+" (the format wa.me links need), or null.
export const phone = (v) => {
  if (!isStr(v)) return null;
  const p = v.replace(/[\s-]/g, "");
  return /^\+?\d{10,15}$/.test(p) ? p.replace(/^\+/, "") : null;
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
