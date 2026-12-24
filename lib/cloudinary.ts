import { createHash } from "node:crypto";

export type UploadResult = { url: string; publicId?: string };

const DATA_URL =
  /^data:image\/(jpeg|png|webp);base64,([a-z0-9+/=]+)$/i;

export function cloudinaryConfig() {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const key = process.env.CLOUDINARY_API_KEY?.trim();
  const secret = process.env.CLOUDINARY_API_SECRET?.trim();
  return cloud && key && secret ? { cloud, key, secret } : null;
}

export function isCloudinaryConfigured(): boolean {
  return !!cloudinaryConfig();
}

/** Validate the declared mime type against the actual magic bytes. */
export function validateImageDataUrl(
  dataUrl: unknown,
  maxBytes = 3 * 1024 * 1024,
): { mime: string; buffer: Buffer; dataUrl: string } | null {
  if (typeof dataUrl !== "string") return null;
  const match = dataUrl.match(DATA_URL);
  if (!match) return null;
  const mime = `image/${match[1]!.toLowerCase()}`;
  const buffer = Buffer.from(match[2]!, "base64");
  if (!buffer.length || buffer.length > maxBytes) return null;
  const hex = buffer.subarray(0, 12).toString("hex");
  const isJpeg = hex.startsWith("ffd8ff");
  const isPng = hex.startsWith("89504e470d0a1a0a");
  const isWebp =
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP";
  if (mime === "image/jpeg" && !isJpeg) return null;
  if (mime === "image/png" && !isPng) return null;
  if (mime === "image/webp" && !isWebp) return null;
  return { mime, buffer, dataUrl };
}

function sign(params: Record<string, string>, secret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1").update(toSign + secret).digest("hex");
}

/**
 * Upload an image to Cloudinary using a server-side signed request.
 * Falls back to an inline data URL when Cloudinary is not configured
 * (suitable for local development only).
 */
export async function uploadImage(
  dataUrl: string,
  folder: string,
  maxBytes = 3 * 1024 * 1024,
): Promise<UploadResult> {
  const valid = validateImageDataUrl(dataUrl, maxBytes);
  if (!valid) throw new Error("Invalid image file.");
  const config = cloudinaryConfig();
  if (!config) return { url: valid.dataUrl };

  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = sign({ folder, timestamp }, config.secret);
  const form = new FormData();
  form.append("file", valid.dataUrl);
  form.append("api_key", config.key);
  form.append("timestamp", timestamp);
  form.append("folder", folder);
  form.append("signature", signature);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloud)}/image/upload`,
    { method: "POST", body: form, signal: AbortSignal.timeout(15000) },
  );
  if (!response.ok) throw new Error("Image upload failed.");
  const uploaded = (await response.json()) as {
    secure_url?: unknown;
    public_id?: unknown;
  };
  if (
    typeof uploaded.secure_url !== "string" ||
    !uploaded.secure_url.startsWith("https://res.cloudinary.com/")
  ) {
    throw new Error("Unexpected upload response.");
  }
  return {
    url: uploaded.secure_url,
    publicId: typeof uploaded.public_id === "string" ? uploaded.public_id : undefined,
  };
}

/** Delete an image previously uploaded to Cloudinary. */
export async function destroyImage(publicId: string): Promise<boolean> {
  const config = cloudinaryConfig();
  if (!config) return false;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = sign({ public_id: publicId, timestamp }, config.secret);
  const body = new URLSearchParams({
    public_id: publicId,
    timestamp,
    api_key: config.key,
    signature,
  });
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloud)}/image/destroy`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) return false;
  const result = (await response.json()) as { result?: string };
  return result.result === "ok";
}
