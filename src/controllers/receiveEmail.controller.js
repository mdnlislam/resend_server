import Email from "../models/email.model.js";
import resend from "../config/resend.js";
import uploadAttachmentsToR2 from "../utils/uploadToR2.js";

// email.received ইভেন্ট: আসা ইমেইল ডাটাবেসে সেভ করে
const saveReceivedEmail = async (data) => {
  // 1. Resend থেকে পুরো ইমেইল (text, html) আনা
  const { data: email, error } = await resend.emails.receiving.get(
    data.email_id,
  );

  if (error || !email) {
    console.error("Resend API Error:", error);
    throw new Error("Failed to retrieve received email");
  }

  // 2. Attachment লিস্ট আনা
  const { data: attachmentList, error: attachmentError } =
    await resend.emails.receiving.attachments.list({
      emailId: data.email_id,
    });

  if (attachmentError) {
    console.error("Attachment API Error:", attachmentError);
    throw new Error("Failed to retrieve attachment list");
  }

  // 3. Attachment R2-তে আপলোড
  const attachments = await uploadAttachmentsToR2(
    data.email_id,
    attachmentList?.data,
  );

  // 4. MongoDB-তে সেভ
  const runUpsert = () =>
    Email.findOneAndUpdate(
    { emailId: data.email_id },
    {
      $set: {
        emailId: data.email_id,
        direction: "inbound",
        from: data.from,
        to: data.to || [],
        subject: data.subject || "",
        text: email.text || "",
        html: email.html || "",
        attachments,
      },
    },
    { upsert: true, returnDocument: "after", runValidators: true },
  );

  // একই ইভেন্ট একসাথে দুবার এলে duplicate key (11000) হতে পারে, তখন আরেকবার চেষ্টা
  try {
    await runUpsert();
  } catch (err) {
    if (err?.code !== 11000) throw err;
    await runUpsert();
  }

  console.log(
    "Received email saved:",
    data.email_id,
    "attachments:",
    attachments.length,
    "/",
    attachmentList?.data?.length || 0,
  );

  return attachments.length;
};

export default saveReceivedEmail;
