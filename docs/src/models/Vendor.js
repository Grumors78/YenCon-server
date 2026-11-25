import mongoose from "mongoose";

const vendorSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    shop: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 300, default: "" },
    town: { type: String, required: true },
    whatsapp: { type: String, required: true },
    logo: { type: String, default: "" },
    verified: { type: Boolean, default: false }, // only an admin can change this
    suspended: { type: Boolean, default: false },
  },
  { timestamps: true }
);

vendorSchema.methods.toPublic = function () {
  return { id: this._id, shop: this.shop, description: this.description, town: this.town, whatsapp: this.whatsapp, logo: this.logo, verified: this.verified };
};

export default mongoose.model("Vendor", vendorSchema);
