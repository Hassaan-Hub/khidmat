import { collections } from "./db";

/**
 * Fixed-window rate limiter backed by MongoDB (TTL cleaned).
 * Returns false when the caller has exceeded the limit.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<boolean> {
  try {
    const { rateLimits } = await collections();
    const now = Date.now();
    const existing = await rateLimits.findOne({ _id: key });
    if (!existing || existing.expiresAt.getTime() <= now) {
      await rateLimits.updateOne(
        { _id: key },
        { $set: { count: 1, expiresAt: new Date(now + windowMs) } },
        { upsert: true },
      );
      return true;
    }
    const updated = await rateLimits.findOneAndUpdate(
      { _id: key },
      { $inc: { count: 1 } },
      { returnDocument: "after" },
    );
    return (updated?.count ?? 1) <= limit;
  } catch {
    // Fail open: a rate limiter outage should not block legitimate users.
    return true;
  }
}
