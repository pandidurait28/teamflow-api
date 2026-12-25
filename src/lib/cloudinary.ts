import crypto from "node:crypto";
import { env } from "@/config/env";

const FOLDER = "teamflow";

const config =
  env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
    ? {
        cloudName: env.CLOUDINARY_CLOUD_NAME,
        apiKey: env.CLOUDINARY_API_KEY,
        apiSecret: env.CLOUDINARY_API_SECRET,
      }
    : null;

export const uploadsEnabled = config !== null;

// cloudinary signature: params sorted by name, joined like a query string, then the secret
export function signParams(params: Record<string, string | number>, secret: string): string {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return crypto.createHash("sha1").update(payload + secret).digest("hex");
}

// what the browser needs to upload one file straight to cloudinary, the secret never leaves the server
export function createUploadTicket() {
  if (!config) return null;
  const timestamp = Math.floor(Date.now() / 1000);
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${config.cloudName}/auto/upload`,
    fields: {
      api_key: config.apiKey,
      timestamp: String(timestamp),
      folder: FOLDER,
      signature: signParams({ folder: FOLDER, timestamp }, config.apiSecret),
    },
  };
}

// uploaded by us, into our own folder
export function isOwnUpload(url: string): boolean {
  return config !== null && parseUpload(url)?.cloudName === config.cloudName;
}

export function parseUpload(url: string) {
  const match =
    /^https:\/\/res\.cloudinary\.com\/([^/]+)\/(image|video|raw)\/upload\/(?:v\d+\/)?(teamflow\/[^?#]+)$/.exec(url);
  if (!match) return null;
  const [, cloudName = "", resourceType = "", path = ""] = match;
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return null;
  }
  // raw files keep the extension in their id, images and videos don't
  const publicId = resourceType === "raw" ? decoded : decoded.replace(/\.[^./]+$/, "");
  return { cloudName, resourceType, publicId };
}

// best effort, the attachment is already gone from the task when this runs
export async function destroyUpload(url: string): Promise<void> {
  const asset = parseUpload(url);
  if (!config || !asset) return;
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { public_id: asset.publicId, timestamp };
  try {
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${config.cloudName}/${asset.resourceType}/destroy`,
      {
        method: "POST",
        body: new URLSearchParams({
          public_id: asset.publicId,
          timestamp: String(timestamp),
          api_key: config.apiKey,
          signature: signParams(params, config.apiSecret),
        }),
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!response.ok) console.error(`[cloudinary] delete failed with ${response.status}`);
  } catch (err) {
    console.error("[cloudinary] delete failed", err);
  }
}
