import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;
const SCRYPT_OPTIONS = { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

function derive(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, SCRYPT_OPTIONS, (error, key) => {
      if (error) reject(error);
      else resolve(`scrypt$131072$8$1$${salt}$${key.toString("hex")}`);
    });
  });
}

export function hashPassword(password: string): Promise<string> {
  return derive(password, randomBytes(16).toString("hex"));
}

/** Timing-safe verification of a password against a stored scrypt hash. */
export async function verifyPassword(password: string, hash?: string): Promise<boolean> {
  if (!hash) {
    // Perform equivalent work so response time does not reveal whether the account exists.
    await derive(password, randomBytes(16).toString("hex"));
    return false;
  }
  const parts = hash.split("$");
  const salt = parts[4];
  if (parts.length !== 6 || parts[0] !== "scrypt" || !salt) return false;
  const computed = await derive(password, salt);
  const a = Buffer.from(computed, "ascii");
  const b = Buffer.from(hash, "ascii");
  return a.length === b.length && timingSafeEqual(a, b);
}
