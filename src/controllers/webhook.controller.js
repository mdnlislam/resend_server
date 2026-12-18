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

// ইভেন্ট অনুযায়ী ঠিক controller-এ পাঠায় (response পাঠানোর পরে background-এ চলে)
const processEvent = async (event) => {
  const data = event.data;

  if (!data?.email_id) {
    console.log("Event ignored:", event.type);
    return;
  }

  // 1. আসা ইমেইল
  if (event.type === "email.received") {
    const count = await saveReceivedEmail(data);
    console.log("Received email saved:", data.email_id, "attachments:", count);
    return;
  }

  // 2. পাঠানো ইমেইল
  if (event.type === "email.sent") {
    const count = await saveSentEmail(data, event.created_at);
    console.log("Sent email saved:", data.email_id, "attachments:", count);
    return;
  }

  // 3. পাঠানো ইমেইলের status (delivered, bounced ...)
  if (STATUS_EVENTS[event.type]) {
    await updateSentEmailStatus(
      STATUS_EVENTS[event.type],
      data,
      event.created_at,
    );
    console.log("Status updated:", data.email_id, STATUS_EVENTS[event.type]);
    return;
  }

  console.log("Event ignored:", event.type);
};

// Resend webhook: signature যাচাই করে সাথে সাথে 200 পাঠায়, তারপর কাজ করে
const handleWebhook = async (req, res) => {
  // 1. Webhook secret চেক
  const secret = process.env.RESEND_WEBHOOK_SECRET;

  if (!secret) {
    console.error("Webhook Error: RESEND_WEBHOOK_SECRET is not configured");
    return res.status(500).json({
      success: false,
      message: "Webhook secret is not configured",
    });
  }

  // 2. Signature যাচাই
  let event;

  try {
    const payload = req.body.toString();

    new Webhook(secret).verify(payload, {
      "svix-id": req.headers["svix-id"],
      "svix-timestamp": req.headers["svix-timestamp"],
      "svix-signature": req.headers["svix-signature"],
    });

    event = JSON.parse(payload);
  } catch (error) {
    console.error("Webhook verification failed:", error.message);
    return res.status(400).json({ success: false, message: "Invalid webhook" });
  }

  console.log("Verified Event:", event.type, event.data?.email_id);

  // 3. Resend-কে সাথে সাথে 200 পাঠানো, যাতে timeout না হয়
  res.status(200).json({ success: true, message: "Webhook received" });

  // 4. DB / R2-এর কাজ background-এ
  processEvent(event).catch((error) => {
    console.error("Webhook processing error:", event.type, error);
  });
};

export default handleWebhook;
