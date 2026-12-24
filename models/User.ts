import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { database } from "../lib/mongodb";

export type User = {
  name: string;
  email: string;
  passwordHash?: string;
  firebaseUid?: string;
  createdAt: Date;
  updatedAt: Date;
};

export type PublicUser = Pick<User, "name" | "email"> & { id: string; createdAt: string; google: boolean };

export async function users() {
  const collection = (await database()).collection<User>("users");
  await collection.createIndex({ email: 1 }, { unique: true });
  await collection.createIndex({ firebaseUid: 1 }, { unique: true, sparse: true });
  return collection;
}

export async function syncGoogleUser(firebaseUid: string, email: string, displayName?: string) {
  const collection = await users();
  const now = new Date();
  const name = displayName?.trim().slice(0, 100) || email.split("@")[0];
  return collection.findOneAndUpdate(
    { firebaseUid },
    {
      $setOnInsert: { firebaseUid, name, createdAt: now },
      $set: { email: email.trim().toLowerCase(), updatedAt: now },
    },
    { upsert: true, returnDocument: "after" }
  );
}

function hashPassword(password: string, salt = randomBytes(16).toString("hex")) {
  return new Promise<string>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(`scrypt$131072$8$1$${salt}$${key.toString("hex")}`);
    });
  });
}

export async function passwordMatches(password: string, hash?: string) {
  const salt = hash?.split("$")[4];
  const computed = await hashPassword(password, salt);
  return !!hash && computed.length === hash.length &&
    timingSafeEqual(Buffer.from(computed), Buffer.from(hash, "ascii"));
}

export class ValidationError extends Error {}

export async function userFields(body: Record<string, unknown>, creating: boolean) {
  const { name, email, password } = body;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 100)
    throw new ValidationError("Enter a name of up to 100 characters.");
  if (typeof email !== "string" || email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
    throw new ValidationError("Enter a valid email address.");
  const fields = { name: name.trim(), email: email.trim().toLowerCase(), updatedAt: new Date() };
  if (!creating && (password === undefined || password === "")) return fields;
  if (typeof password !== "string" || !password.trim() || password.length < 8 || password.length > 128)
    throw new ValidationError("Password must be 8–128 characters.");
  return { ...fields, passwordHash: await hashPassword(password) };
}
