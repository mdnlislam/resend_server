import mongoose from "mongoose";

const attachmentSchema = new mongoose.Schema(
  {
    attachmentId: {
      type: String,
      required: true,
    },
    filename: {
      type: String,
      required: true,
    },
    contentType: {
      type: String,
      required: true,
    },
    size: {
      type: Number,
      required: true,
    },
    objectKey: {
      type: String,
      required: true,
    },
    bucket: {
      type: String,
      required: true,
    },
  },
  { _id: false },
);

const emailSchema = new mongoose.Schema(
  {
    emailId: {
      type: String,
      required: true,
      unique: true,
    },

    from: {
      type: String,
      required: true,
    },

    to: {
      type: [String],
      default: [],
    },

    subject: {
      type: String,
      default: "",
    },

    text: {
      type: String,
      default: "",
    },

    html: {
      type: String,
      default: "",
    },

    attachments: {
      type: [attachmentSchema],
      default: [],
    },

    // "inbound" = received email, "outbound" = sent email
    direction: {
      type: String,
      enum: ["inbound", "outbound"],
      default: "inbound",
      index: true,
    },

    cc: {
      type: [String],
      default: [],
    },

    bcc: {
      type: [String],
      default: [],
    },

    replyTo: {
      type: [String],
      default: [],
    },

    // Latest status of a sent email (sent, delivered, bounced, ...)
    status: {
      type: String,
      default: "",
    },

    lastEventAt: {
      type: Date,
    },
  },
  { timestamps: true },
);

const Email = mongoose.model("Email", emailSchema);

export default Email;
