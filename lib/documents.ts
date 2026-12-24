/** Validation for private supporting documents (stored in MongoDB, never public URLs). */
const DOCUMENT_DATA_URL =
  /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([a-z0-9+/=]+)$/i;

export type ValidDocument = { mime: string; buffer: Buffer; dataUrl: string };

export function validateDocumentDataUrl(
  dataUrl: unknown,
  maxBytes = 2 * 1024 * 1024,
): ValidDocument | null {
  if (typeof dataUrl !== "string") return null;
  const match = dataUrl.match(DOCUMENT_DATA_URL);
  if (!match) return null;
  const mime = match[1]!.toLowerCase();
  const buffer = Buffer.from(match[2]!, "base64");
  if (!buffer.length || buffer.length > maxBytes) return null;
  if (mime === "application/pdf") {
    if (buffer.toString("ascii", 0, 5) !== "%PDF-") return null;
    return { mime, buffer, dataUrl };
  }
  const hex = buffer.subarray(0, 12).toString("hex");
  const isJpeg = hex.startsWith("ffd8ff");
  const isPng = hex.startsWith("89504e470d0a1a0a");
  const isWebp =
    buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
  if (mime === "image/jpeg" && !isJpeg) return null;
  if (mime === "image/png" && !isPng) return null;
  if (mime === "image/webp" && !isWebp) return null;
  return { mime, buffer, dataUrl };
}
