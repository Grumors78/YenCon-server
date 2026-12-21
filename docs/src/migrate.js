import Product from "./models/Product.js";
import Vendor from "./models/Vendor.js";

// Small clean-ups of data saved by older versions. Runs at every start and does nothing once the data is fixed.
export async function fixOldData() {
  // The category "Home" is now "Home & living".
  const cat = await Product.updateMany({ category: "Home" }, { $set: { category: "Home & living" } });
  if (cat.modifiedCount) console.log(`Renamed category "Home" to "Home & living" on ${cat.modifiedCount} product(s).`);

  // WhatsApp links need the country code: 0703... becomes 234703...
  const wa = await Vendor.updateMany(
    { whatsapp: /^0\d{10}$/ },
    [{ $set: { whatsapp: { $concat: ["234", { $substrCP: ["$whatsapp", 1, 10] }] } } }]
  );
  if (wa.modifiedCount) console.log(`Fixed the WhatsApp number on ${wa.modifiedCount} shop(s).`);
}
