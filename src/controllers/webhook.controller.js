import { Webhook } from "svix";
import Email from "../models/email.model.js";

const receiveEmail = async (req, res) => {
  try {
    if (!process.env.RESEND_WEBHOOK_SECRET) {
      return res.status(500).json({
        success: false,
        message: "Webhook secret is not configured",
      });
    }

    const webhook = new Webhook(process.env.RESEND_WEBHOOK_SECRET);

    const event = webhook.verify(req.body.toString(), {
      "svix-id": req.headers["svix-id"],
      "svix-timestamp": req.headers["svix-timestamp"],
      "svix-signature": req.headers["svix-signature"],
    });

    if (event.type !== "email.received") {
      return res.status(200).json({
        message: "Event ignored",
      });
    }

    const data = event.data;

    await Email.findOneAndUpdate(
      { emailId: data.email_id },
      {
        emailId: data.email_id,
        from: data.from,
        to: data.to || [],
        subject: data.subject || "",
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
      },
    );

    return res.status(200).json({
      success: true,
      message: "Email saved successfully",
    });
  } catch (error) {
    console.error("Webhook Error:", error.message);

    return res.status(400).json({
      success: false,
      message: "Webhook verification or processing failed",
    });
  }
};

export default receiveEmail;
