import Product from "./models/Product.js";
import Vendor from "./models/Vendor.js";
import { listFolder, destroyIds, publicIdFromUrl } from "./cloudinary.js";

// A photo uploaded in the last day may belong to a form someone is still filling in, so it is never counted as unused.
const MIN_AGE_MS = 24 * 60 * 60 * 1000;

// Every photo that a product or a shop logo still points to.
async function linkedPhotoIds() {
  const used = new Set();
  for await (const p of Product.find().select("images").lean().cursor()) {
    for (const url of p.images || []) { const id = publicIdFromUrl(url); if (id) used.add(id); }
  }
  for await (const v of Vendor.find().select("logo").lean().cursor()) {
    const id = publicIdFromUrl(v.logo);
    if (id) used.add(id);
  }
  return used;
}

// Photos in Cloudinary that nothing links to (uploaded, then the form was abandoned).
export async function findUnusedPhotos() {
  const used = await linkedPhotoIds();
  const cutoff = Date.now() - MIN_AGE_MS;
  const unused = [];
  let total = 0, cursor = null;
  do {
    const { resources, next } = await listFolder(cursor);
    for (const r of resources) {
      total++;
      if (!used.has(r.public_id) && new Date(r.created_at).getTime() < cutoff) unused.push(r.public_id);
    }
    cursor = next;
  } while (cursor);
  return { total, linked: used.size, unused };
}

export async function deleteUnusedPhotos() {
  const { linked, unused } = await findUnusedPhotos();
  // Safety net: if the database looks empty (wrong database, outage) don't wipe the whole folder.
  if (linked === 0 && unused.length > 0) throw new Error("No photos are linked to any product or shop right now, so nothing was deleted.");
  for (let i = 0; i < unused.length; i += 100) await destroyIds(unused.slice(i, i + 100));
  return unused.length;
}
