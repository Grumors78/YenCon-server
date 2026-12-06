import { config } from "./config.js";

const FOLDER = "yencon"; // the folder uploads.js signs uploads into. Nothing outside it is ever touched.
const { cloudName, apiKey, apiSecret } = config.cloudinary;

export const cloudinaryReady = () => Boolean(cloudName && apiKey && apiSecret);

const auth = () => "Basic " + Buffer.from(`${apiKey}:${apiSecret}`).toString("base64");
const base = () => `https://api.cloudinary.com/v1_1/${cloudName}`;

// https://res.cloudinary.com/<cloud>/image/upload/v123/yencon/abc.jpg  ->  "yencon/abc"
// Returns null for anything that isn't one of our own photos.
export function publicIdFromUrl(url) {
  if (typeof url !== "string" || !cloudName) return null;
  const prefix = `https://res.cloudinary.com/${cloudName}/image/upload/`;
  if (!url.startsWith(prefix)) return null;
  const parts = url.slice(prefix.length).split(/[?#]/)[0].split("/");
  const i = parts.indexOf(FOLDER);
  if (i < 0) return null;
  const id = parts.slice(i).join("/").replace(/\.[a-z0-9]+$/i, "");
  try { return decodeURIComponent(id); } catch { return null; }
}

// Deletes up to 100 photos by public id.
export async function destroyIds(ids) {
  if (!cloudinaryReady() || ids.length === 0) return;
  const qs = new URLSearchParams({ invalidate: "true" }); // also clears the cached copy on Cloudinary's CDN
  ids.forEach((id) => qs.append("public_ids[]", id));
  const res = await fetch(`${base()}/resources/image/upload?${qs}`, { method: "DELETE", headers: { Authorization: auth() }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Cloudinary answered ${res.status}`);
}

// Best effort and never throws: a failed cleanup must not break deleting a product or an account.
export async function deleteImages(urls) {
  try {
    if (!cloudinaryReady()) return;
    const ids = [...new Set((urls || []).map(publicIdFromUrl).filter(Boolean))];
    for (let i = 0; i < ids.length; i += 100) await destroyIds(ids.slice(i, i + 100));
  } catch (err) {
    console.error("Cloudinary cleanup failed:", err.message);
  }
}

// One page (up to 500) of everything uploaded into our folder.
export async function listFolder(cursor) {
  const qs = new URLSearchParams({ prefix: `${FOLDER}/`, max_results: "500" });
  if (cursor) qs.set("next_cursor", cursor);
  const res = await fetch(`${base()}/resources/image/upload?${qs}`, { headers: { Authorization: auth() }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Cloudinary answered ${res.status}`);
  const data = await res.json();
  return { resources: data.resources || [], next: data.next_cursor || null };
}
