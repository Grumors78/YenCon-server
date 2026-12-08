import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  type: { type: String, enum: ["product", "shop", "support", "system"], default: "system" },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  body: { type: String, trim: true, maxlength: 300, default: "" },
  link: { type: String, maxlength: 120, default: "" }, // a path inside the app, e.g. /product/123
  read: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, read: 1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 }); // old notifications delete themselves after 90 days

notificationSchema.methods.toPublic = function () {
  return { id: this._id, type: this.type, title: this.title, body: this.body, link: this.link, read: this.read, createdAt: this.createdAt };
};

export default mongoose.model("Notification", notificationSchema);
