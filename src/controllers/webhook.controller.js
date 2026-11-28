import { Webhook } from "svix";
import Email from "../models/email.model.js";
import resend from "../config/resend.js";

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

    // 2. Get raw payload
    const payload = req.body.toString();

    // 3. Verify webhook signature
    const webhook = new Webhook(secret);

    webhook.verify(payload, {
      "svix-id": req.headers["svix-id"],
      "svix-timestamp": req.headers["svix-timestamp"],
      "svix-signature": req.headers["svix-signature"],
    });

    // 4. Parse verified event
    const event = JSON.parse(payload);

    console.log("Verified Event:", event);

    // 5. Check event type
    if (event.type !== "email.received") {
      return res.status(200).json({
        success: true,
        message: "Event ignored",
      });
    }

    const data = event.data;

    if (!data || !data.email_id) {
      throw new Error("Email ID is missing");
    }

    // 6. Get full email body from Resend
    const { data: email, error } = await resend.emails.receiving.get(
      data.email_id,
    );

    if (error) {
      console.error("Resend API Error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to retrieve email content",
      });
    }

    if (!email) {
      return res.status(500).json({
        success: false,
        message: "Email content not found",
      });
    }

    console.log("Receiving API Error:", error);

    console.log("Email Data Keys:", email ? Object.keys(email) : null);

    console.log("Text Available:", Boolean(email?.text));
    console.log("HTML Available:", Boolean(email?.html));

    // 7. Save complete email to MongoDB
    await Email.findOneAndUpdate(
      { emailId: data.email_id },
      {
        emailId: data.email_id,
        from: data.from,
        to: data.to || [],
        subject: data.subject || "",
        text: email.text || "",
        html: email.html || "",
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
      },
    );

    // 8. Success response
    return res.status(200).json({
      success: true,
      message: "Email and body saved successfully",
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
