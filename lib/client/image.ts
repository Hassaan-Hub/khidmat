/**
 * Client-side image preparation.
 * Re-encodes images through a canvas so EXIF metadata (including GPS
 * coordinates) is stripped before upload, and keeps payloads small.
 */
export type PreparedImage = { dataUrl: string; width: number; height: number; bytes: number };

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;

export async function prepareImage(file: File, maxDim = 1600, quality = 0.85): Promise<PreparedImage> {
  if (!ALLOWED.includes(file.type)) {
    throw new Error("Only JPG, PNG or WebP images are supported.");
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error("Image is too large. Choose a file under 8 MB.");
  }
  const bitmap = await loadBitmap(file);
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not process this image.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  if ("close" in bitmap && typeof bitmap.close === "function") bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  const bytes = Math.round(((dataUrl.length - "data:image/jpeg;base64,".length) * 3) / 4);
  if (bytes > 3 * 1024 * 1024) {
    throw new Error("Processed image is still too large. Try a smaller photo.");
  }
  return { dataUrl, width, height, bytes };
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      /* fall through to <img> decoding */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not read this image."));
      image.src = url;
    });
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Read a supporting document (image or PDF) as a data URL without modification. */
export function readDocument(file: File, maxBytes = 2 * 1024 * 1024): Promise<string> {
  const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (!allowed.includes(file.type)) {
    return Promise.reject(new Error("Upload a JPG, PNG, WebP or PDF file."));
  }
  if (file.size > maxBytes) {
    return Promise.reject(new Error("File is too large. Maximum size is 2 MB."));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read this file."));
    reader.readAsDataURL(file);
  });
}
