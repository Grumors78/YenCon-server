import mongoose from "mongoose";
import { encrypt, decrypt } from "../secure.js";

const vendorSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    shop: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 300, default: "" },
    town: { type: String, required: true },
    whatsapp: { type: String, required: true },
    logo: { type: String, default: "" },
    area: { type: String, trim: true, maxlength: 100, default: "" }, // public area or landmark
    address: { type: String, trim: true, default: "", set: encrypt, get: decrypt }, // private: owner and admin only
    callNumber: { type: String, default: "" },
    showCall: { type: Boolean, default: false },
    verified: { type: Boolean, default: false }, // only an admin can change this
    suspended: { type: Boolean, default: false },
    tier: { type: Number, default: 1, min: 1 }, // verification level, shown once verified
    tierNoticeAt: { type: Date }, // when the seller was told in the app
    tierEmailAt: { type: Date }, // when the verification email was sent
  },
  { timestamps: true }
);

vendorSchema.methods.toPublic = function () {
  return { id: this._id, shop: this.shop, description: this.description, town: this.town, whatsapp: this.whatsapp, logo: this.logo, verified: this.verified, area: this.area, callNumber: this.showCall ? this.callNumber : "" };
};

// Shop details a seller must fill before posting or editing products.
vendorSchema.methods.missingFields = function () {
  return ["area", "address"].filter((k) => !this[k]);
};

// For the shop's own owner and admins only. Never send this to the public.
vendorSchema.methods.toOwner = function () {
  return { ...this.toPublic(), address: this.address, callNumber: this.callNumber, showCall: this.showCall === true, missing: this.missingFields() };
};

export default mongoose.model("Vendor", vendorSchema);
