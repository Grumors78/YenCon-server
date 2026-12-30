import Vendor from "./models/Vendor.js";
import User from "./models/User.js";
import { notify } from "./notify.js";
import { mailReady, sendMail, verifiedEmail } from "./mail.js";
import { config } from "./config.js";

// Tells a seller their shop is verified: in the app, then by email. Never throws.
// The two dates record what was delivered, so the catch-up below never sends twice.
export async function tellVerified(v, { inApp = true, email = true } = {}) {
  try {
    const tier = v.tier || 1;
    if (inApp) {
      const made = await notify([v.user], { type: "shop", title: `Your shop is Tier ${tier} verified`, body: `You are currently at Tier ${tier}. Customers now see the verified badge on your shop.`, link: "/dashboard" });
      if (made) await Vendor.updateOne({ _id: v._id }, { tierNoticeAt: new Date() });
    }
    if (!email || !mailReady()) return;
    const owner = await User.findById(v.user).select("name email").lean();
    if (!owner?.email) return; // phone-only account
    await sendMail({ to: owner.email, ...verifiedEmail({ name: owner.name, shop: v.shop, tier, link: `${config.appUrl}/dashboard` }) });
    await Vendor.updateOne({ _id: v._id }, { tierEmailAt: new Date() });
  } catch (err) {
    console.error("Verification notice failed:", err.message);
  }
}

// Sellers verified before these notices existed. Safe to run at every start.
export async function catchUpVerified() {
  const shops = await Vendor.find({ verified: true, suspended: false });
  for (const v of shops) {
    if (v.tierNoticeAt && v.tierEmailAt) continue;
    await tellVerified(v, { inApp: !v.tierNoticeAt, email: !v.tierEmailAt });
  }
}
