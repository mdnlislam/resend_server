import { Webhook } from "svix";
import Email from "../models/email.model.js";

const receiveEmail = async (req, res) => {
  try {
    // 1. Check webhook secret
    if (!process.env.RESEND_WEBHOOK_SECRET) {
      return res.status(500).json({
        success: false,
        message: "Webhook secret is not configured",
      });
    }

    // 2. Create webhook instance
    const webhook = new Webhook(process.env.RESEND_WEBHOOK_SECRET);

    // 3. Verify webhook signature
    const event = webhook.verify(req.body.toString(), {
      "svix-id": req.headers["svix-id"],
      "svix-timestamp": req.headers["svix-timestamp"],
      "svix-signature": req.headers["svix-signature"],
    });

    console.log("Verified Event:", event);

    // 4. Check event
    if (!event || !event.type) {
      throw new Error("Webhook event is empty or invalid");
    }

    // 5. Ignore other event types
    if (event.type !== "email.received") {
      return res.status(200).json({
        success: true,
        message: "Event ignored",
      });
    }

    // 6. Get email data
    const data = event.data;

    if (!data || !data.email_id) {
      throw new Error("Email data or email ID is missing");
    }

    // 7. Save email to MongoDB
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

    // 8. Send success response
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
