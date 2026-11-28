import { Webhook } from "svix";
import Email from "../models/email.model.js";

const receiveEmail = async (req, res) => {
  try {
    // 1. Check webhook secret
    const secret = process.env.RESEND_WEBHOOK_SECRET;

    if (!secret) {
      return res.status(500).json({
        success: false,
        message: "Webhook secret is not configured",
      });
    }

    // 2. Get raw request body
    const payload = req.body.toString();

    // 3. Create Svix webhook
    const webhook = new Webhook(secret);

    // 4. Verify signature
    webhook.verify(payload, {
      "svix-id": req.headers["svix-id"],
      "svix-timestamp": req.headers["svix-timestamp"],
      "svix-signature": req.headers["svix-signature"],
    });

    // 5. Parse verified event
    const event = JSON.parse(payload);

    console.log("Verified Event:", event);

    // 6. Check event type
    if (event.type !== "email.received") {
      return res.status(200).json({
        success: true,
        message: "Event ignored",
      });
    }

    // 7. Get email data
    const data = event.data;

    if (!data || !data.email_id) {
      throw new Error("Email ID is missing");
    }

    // 8. Save email to MongoDB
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

    // 9. Success response
    return res.status(200).json({
      success: true,
      message: "Email saved successfully",
    });
  } catch (error) {
    console.error("Webhook Error:", error);

    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export default receiveEmail;
