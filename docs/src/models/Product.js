import mongoose from "mongoose";

const productSchema = new mongoose.Schema(
  {
    vendor: { type: mongoose.Schema.Types.ObjectId, ref: "Vendor", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    price: { type: Number, required: true, min: 1 },
    category: { type: String, required: true, index: true },
    images: { type: [String], default: [] },
    soldOut: { type: Boolean, default: false },
    hidden: { type: Boolean, default: false }, // set by an admin when moderating
    promoted: { type: Boolean, default: false, index: true }, // shown on the Ads page; set by an admin
  },
  { timestamps: true }
);
productSchema.index({ title: "text", description: "text" });

productSchema.methods.toPublic = function () {
  const v = this.vendor && typeof this.vendor.toPublic === "function" ? this.vendor : null;
  return {
    id: this._id,
    title: this.title,
    description: this.description,
    price: this.price,
    category: this.category,
    images: this.images,
    soldOut: this.soldOut,
    hidden: this.hidden,
    promoted: this.promoted === true,
    createdAt: this.createdAt,
    vendorId: v ? v._id : this.vendor,
    vendor: v ? v.toPublic() : undefined,
  };
};

export default mongoose.model("Product", productSchema);
