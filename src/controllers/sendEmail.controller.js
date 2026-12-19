import Email from "../models/email.model.js";
import resend from "../config/resend.js";
import uploadAttachmentsToR2 from "../utils/uploadToR2.js";

// একই ইমেইলের দুটো ইভেন্ট একসাথে এলে duplicate key (11000) হতে পারে, তখন আরেকবার চেষ্টা
const upsertWithRetry = async (run) => {
  try {
    return await run();
  } catch (err) {
    if (err?.code !== 11000) throw err;
    return await run();
  }
};

// email.sent ইভেন্ট: Postman / Resend API দিয়ে পাঠানো ইমেইল ডাটাবেসে সেভ করে
export const saveSentEmail = async (data, eventCreatedAt) => {
  // 1. Resend থেকে পুরো পাঠানো ইমেইল (text, html, cc, bcc) আনা
  const { data: email, error } = await resend.emails.get(data.email_id);

  if (error || !email) {
    console.error("Resend API Error:", error);
    throw new Error("Failed to retrieve sent email");
  }

  // 2. Attachment লিস্ট আনা
  const { data: attachmentList, error: attachmentError } =
    await resend.emails.attachments.list({
      emailId: data.email_id,
    });

  if (attachmentError) {
    console.error("Attachment API Error:", attachmentError);
    throw new Error("Failed to retrieve sent attachment list");
  }

  // 3. Attachment R2-তে আপলোড
  const attachments = await uploadAttachmentsToR2(
    data.email_id,
    attachmentList?.data,
  );

  // 4. MongoDB-তে সেভ
  await upsertWithRetry(() =>
    Email.findOneAndUpdate(
    { emailId: data.email_id },
    {
      $set: {
        emailId: data.email_id,
        direction: "outbound",
        from: email.from || data.from,
        to: email.to || data.to || [],
        cc: email.cc || [],
        bcc: email.bcc || [],
        replyTo: email.reply_to || [],
        subject: email.subject || data.subject || "",
        text: email.text || "",
        html: email.html || "",
        attachments,
      },
      // delivered আগে চলে এলে সেই status রেখে দেবে, "sent" দিয়ে মুছবে না
      $setOnInsert: {
        status: "sent",
        lastEventAt: eventCreatedAt ? new Date(eventCreatedAt) : new Date(),
      },
    },
    { upsert: true, returnDocument: "after", runValidators: true },
    ),
  );

  console.log(
    "Sent email saved:",
    data.email_id,
    "attachments:",
    attachments.length,
    "/",
    attachmentList?.data?.length || 0,
  );

  return attachments.length;
};

// email.delivered / bounced / opened ...: পাঠানো ইমেইলের status আপডেট করে
export const updateSentEmailStatus = async (status, data, eventCreatedAt) => {
  const eventTime = eventCreatedAt ? new Date(eventCreatedAt) : new Date();

  try {
    await Email.findOneAndUpdate(
      {
        emailId: data.email_id,
        // শুধু নতুন ইভেন্ট হলে আপডেট হবে
        $or: [
          { lastEventAt: { $exists: false } },
          { lastEventAt: { $lte: eventTime } },
        ],
      },
      {
        $set: { status, lastEventAt: eventTime },
        $setOnInsert: {
          direction: "outbound",
          from: data.from,
          to: data.to || [],
          subject: data.subject || "",
        },
      },
      { upsert: true, returnDocument: "after" },
    );

    console.log("Status updated:", data.email_id, status);
  } catch (err) {
    // 11000 = ডাটাবেসে আরও নতুন status আছে, এই পুরোনো ইভেন্ট বাদ
    if (err?.code !== 11000) throw err;
  }
};
