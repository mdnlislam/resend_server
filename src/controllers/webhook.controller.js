import { Webhook } from "svix";
import saveReceivedEmail from "./receiveEmail.controller.js";
import {
  saveSentEmail,
  updateSentEmailStatus,
} from "./sendEmail.controller.js";

// পাঠানো ইমেইলের status ইভেন্টগুলো
const STATUS_EVENTS = {
  "email.delivered": "delivered",
  "email.delivery_delayed": "delivery_delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
  "email.suppressed": "suppressed",
  "email.opened": "opened",
  "email.clicked": "clicked",
};

// Resend webhook: যাচাই করে ইভেন্ট অনুযায়ী ঠিক controller-এ পাঠায়
const handleWebhook = async (req, res) => {
  try {
    // 1. Webhook secret চেক
    const secret = process.env.RESEND_WEBHOOK_SECRET;

    if (!secret) {
      return res.status(500).json({
        success: false,
        message: "Webhook secret is not configured",
      });
    }

    // 2. Signature যাচাই
    const payload = req.body.toString();

    new Webhook(secret).verify(payload, {
      "svix-id": req.headers["svix-id"],
      "svix-timestamp": req.headers["svix-timestamp"],
      "svix-signature": req.headers["svix-signature"],
    });

    const event = JSON.parse(payload);
    const data = event.data;

    console.log("Verified Event:", event.type, data?.email_id);

    if (!data?.email_id) {
      return res.status(200).json({ success: true, message: "Event ignored" });
    }

    // 3. আসা ইমেইল
    if (event.type === "email.received") {
      const count = await saveReceivedEmail(data);

      return res.status(200).json({
        success: true,
        message: "Received email saved",
        attachmentsUploaded: count,
      });
    }

    // 4. পাঠানো ইমেইল
    if (event.type === "email.sent") {
      const count = await saveSentEmail(data, event.created_at);

      return res.status(200).json({
        success: true,
        message: "Sent email saved",
        attachmentsUploaded: count,
      });
    }

    // 5. পাঠানো ইমেইলের status (delivered, bounced ...)
    if (STATUS_EVENTS[event.type]) {
      await updateSentEmailStatus(
        STATUS_EVENTS[event.type],
        data,
        event.created_at,
      );

      return res.status(200).json({ success: true, message: "Status updated" });
    }

    return res.status(200).json({ success: true, message: "Event ignored" });
  } catch (error) {
    console.error("Webhook Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export default handleWebhook;
