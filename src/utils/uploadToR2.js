import { PutObjectCommand } from "@aws-sdk/client-s3";
import r2 from "../config/r2.js";

const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB

// ফাইলের extension থেকে content type
const EXTENSION_TYPES = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  heic: "image/heic",
  heif: "image/heif",
  pdf: "application/pdf",
};

// Resend content_type না দিলে (বা octet-stream দিলে) extension দেখে type বের করে
const resolveContentType = (attachment) => {
  const given = (attachment.content_type || "")
    .toLowerCase()
    .split(";")[0]
    .trim();

  if (given && given !== "application/octet-stream") {
    return given;
  }

  const ext = (attachment.filename || "").split(".").pop().toLowerCase();
  return EXTENSION_TYPES[ext] || given;
};

// Resend থেকে ছবি/PDF attachment ডাউনলোড করে Cloudflare R2-তে আপলোড করে
const uploadAttachmentsToR2 = async (emailId, attachments) => {
  const bucketName = process.env.R2_BUCKET_NAME;

  if (!bucketName) {
    throw new Error("R2_BUCKET_NAME is not configured");
  }

  const savedAttachments = [];

  for (const attachment of attachments || []) {
    const contentType = resolveContentType(attachment);

    // শুধু Image আর PDF
    const isImage = contentType.startsWith("image/");
    const isPdf = contentType === "application/pdf";

    if (!isImage && !isPdf) {
      console.log(
        "Unsupported file:",
        attachment.filename,
        "content_type:",
        attachment.content_type,
      );
      continue;
    }

    if (attachment.size > MAX_FILE_SIZE) {
      console.log("File too large:", attachment.filename);
      continue;
    }

    if (!attachment.download_url) {
      console.log("Download URL missing:", attachment.filename);
      continue;
    }

    // 1. Resend থেকে ফাইল ডাউনলোড
    const response = await fetch(attachment.download_url);

    if (!response.ok) {
      throw new Error(`Download failed: ${attachment.filename}`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());

    if (buffer.length > MAX_FILE_SIZE) {
      console.log("Downloaded file too large:", attachment.filename);
      continue;
    }

    // 2. নিরাপদ ফাইল নাম
    const safeFilename = (attachment.filename || "attachment").replace(
      /[^a-zA-Z0-9._-]/g,
      "_",
    );

    const objectKey = `${emailId}/${attachment.id}/${safeFilename}`;

    // 3. R2-তে আপলোড
    await r2.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: objectKey,
        Body: buffer,
        ContentType: contentType,
        ContentLength: buffer.length,
      }),
    );

    console.log("R2 Upload Success:", safeFilename);

    savedAttachments.push({
      attachmentId: attachment.id,
      filename: safeFilename,
      contentType: contentType,
      size: buffer.length,
      objectKey: objectKey,
      bucket: bucketName,
    });
  }

  return savedAttachments;
};

export default uploadAttachmentsToR2;
