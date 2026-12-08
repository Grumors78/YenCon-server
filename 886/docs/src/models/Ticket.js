import mongoose from "mongoose";

const ticketSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, // empty when a visitor wrote without an account
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 120 }, // replies are emailed here
    category: { type: String, required: true },
    subject: { type: String, required: true, trim: true, maxlength: 100 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: ["open", "answered", "closed"], default: "open", index: true },
    replies: [{ by: String, text: { type: String, maxlength: 3000 }, at: { type: Date, default: Date.now }, _id: false }],
  },
  { timestamps: true }
);

ticketSchema.methods.toPublic = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    category: this.category,
    subject: this.subject,
    message: this.message,
    status: this.status,
    hasAccount: Boolean(this.user),
    replies: this.replies.map((r) => ({ by: r.by, text: r.text, at: r.at })),
    createdAt: this.createdAt,
  };
};

export default mongoose.model("Ticket", ticketSchema);
