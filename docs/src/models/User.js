import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, lowercase: true, trim: true, unique: true, sparse: true },
    phone: { type: String, trim: true, unique: true, sparse: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["customer", "vendor", "admin"], default: "customer" },
    suspended: { type: Boolean, default: false },
    passwordChangedAt: { type: Date },
    resetTokenHash: { type: String, select: false }, // sha-256 of the emailed reset token (never the token itself)
    resetExpires: { type: Date },
    saved: { type: [mongoose.Schema.Types.ObjectId], default: [], select: false }, // products saved for later, synced across devices
    failedLogins: { type: Number, default: 0 }, // wrong passwords in a row (login lockout)
    lastFailedAt: { type: Date },
    lockUntil: { type: Date }, // while this is in the future, logins are refused
  },
  { timestamps: true }
);

userSchema.methods.toPublic = function () {
  return { id: this._id, name: this.name, email: this.email, phone: this.phone, role: this.role };
};

userSchema.index({ saved: 1 }); // finds who saved a product

export default mongoose.model("User", userSchema);
