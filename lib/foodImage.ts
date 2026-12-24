import { createHash } from "node:crypto";

export async function foodImage(data: string) {
  const {
    CLOUDINARY_CLOUD_NAME: cloud,
    CLOUDINARY_API_KEY: key,
    CLOUDINARY_API_SECRET: secret,
  } = process.env;
  if (!data) return "";
  const bytes = Buffer.from(data.split(",")[1], "base64");
  const valid =
    bytes.subarray(0, 3).toString("hex") === "ffd8ff" ||
    bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" ||
    (bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP");
  if (!valid) throw Error("Invalid food photo");
  if (!cloud || !key || !secret) return data;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const folder = "khidmat/meals";
  const signature = createHash("sha256")
    .update("folder=" + folder + "&timestamp=" + timestamp + secret)
    .digest("hex");
  const form = new FormData();
  for (const [name, value] of Object.entries({
    folder,
    timestamp,
    signature,
    api_key: key,
    file: data,
  }))
    form.append(name, value);
  const response = await fetch(
    "https://api.cloudinary.com/v1_1/" +
      encodeURIComponent(cloud) +
      "/image/upload",
    { method: "POST", body: form, signal: AbortSignal.timeout(12000) },
  );
  if (!response.ok) throw Error("Photo upload failed");
  const uploaded = await response.json();
  if (
    typeof uploaded.secure_url !== "string" ||
    !uploaded.secure_url.startsWith("https://res.cloudinary.com/")
  )
    throw Error("Invalid image response");
  return uploaded.secure_url;
}
