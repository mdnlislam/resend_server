import mongoose from "mongoose";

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
  },
  { timestamps: true },
);

const Email = mongoose.model("Email", emailSchema);

export default Email;
