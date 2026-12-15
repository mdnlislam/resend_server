import { Webhook } from "svix";
import Email from "../models/email.model.js";
import resend from "../config/resend.js";
import r2 from "../config/r2.js"; // আপনার R2 S3Client ফাইলের সঠিক পাথ দিন
import { PutObjectCommand } from "@aws-sdk/client-s3";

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

    // 7. Get attachment list from Resend
    const { data: attachmentList, error: attachmentError } =
      await resend.emails.receiving.attachments.list({
        emailId: data.email_id,
      });

    if (attachmentError) {
      console.error("Attachment API Error:", attachmentError);

      return res.status(500).json({
        success: false,
        message: "Failed to retrieve attachment list",
      });
    }

    console.log(
      "Attachment List Response:",
      JSON.stringify(attachmentList, null, 2),
    );

    const savedAttachments = [];
    const bucketName = process.env.R2_BUCKET_NAME;

    if (!bucketName) {
      throw new Error("R2_BUCKET_NAME is not configured");
    }

    // 8. Upload Image and PDF to Cloudflare R2
    for (const attachment of attachmentList?.data || []) {
      try {
        const contentType = attachment.content_type || "";

        // Only Image and PDF allowed
        const isImage = contentType.startsWith("image/");
        const isPdf = contentType === "application/pdf";

        if (!isImage && !isPdf) {
          console.log("Unsupported file:", attachment.filename);
          continue;
        }

        // Maximum file size: 20 MB
        if (attachment.size > 20 * 1024 * 1024) {
          console.log("File too large:", attachment.filename);
          continue;
        }

        if (!attachment.download_url) {
          console.log("Download URL missing:", attachment.filename);
          continue;
        }

        // 9. Download file from Resend
        const response = await fetch(attachment.download_url);

        if (!response.ok) {
          throw new Error(`Download failed: ${attachment.filename}`);
        }

        const buffer = Buffer.from(await response.arrayBuffer());

        if (buffer.length > 20 * 1024 * 1024) {
          console.log("Downloaded file too large:", attachment.filename);
          continue;
        }

        // 10. Create safe file name
        const safeFilename = (attachment.filename || "attachment").replace(
          /[^a-zA-Z0-9._-]/g,
          "_",
        );

        const objectKey = `${data.email_id}/${attachment.id}/${safeFilename}`;

        // 11. Upload to Cloudflare R2
        await r2.send(
          new PutObjectCommand({
            Bucket: bucketName,
            Key: objectKey,
            Body: buffer,
            ContentType: contentType,
            ContentLength: buffer.length,
          }),
        );

        // 12. Save attachment information
        savedAttachments.push({
          attachmentId: attachment.id,
          filename: safeFilename,
          contentType: contentType,
          size: buffer.length,
          objectKey: objectKey,
          bucket: bucketName,
        });

        console.log("R2 Upload Success:", safeFilename);
      } catch (attachmentError) {
        console.error(
          "Attachment Upload Error:",
          attachment.filename,
          attachmentError,
        );

        // Stop processing if an upload fails
        throw attachmentError;
      }
    }

    // 13. Save complete email and attachments to MongoDB
    await Email.findOneAndUpdate(
      { emailId: data.email_id },
      {
        $set: {
          emailId: data.email_id,
          from: data.from,
          to: data.to || [],
          subject: data.subject || "",
          text: email.text || "",
          html: email.html || "",
          attachments: savedAttachments,
        },
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
      },
    );

    // 14. Success response
    return res.status(200).json({
      success: true,
      message: "Email and attachments saved successfully",
      attachmentsUploaded: savedAttachments.length,
    });
  } catch (error) {
    console.error("Webhook Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

export default receiveEmail;
