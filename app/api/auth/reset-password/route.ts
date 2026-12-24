import { createHash } from "node:crypto";
import { collections, ensureIdentityIndexes } from "@/lib/db";
import { jsonError, jsonOk, readJson } from "@/lib/http";
import { invalidateUserSessions, sameOrigin } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { rateLimit } from "@/lib/rateLimit";
import { clientIp } from "@/lib/http";
import { firstIssue, resetPasswordSchema } from "@/lib/validation";

/** Complete a password reset with a single-use, short-lived token. */
export async function POST(request: Request) {
  try {
    await ensureIdentityIndexes();
    if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
    const body = await readJson(request);
    if (!body) return jsonError("Expected a JSON request.", 415);
    const parsed = resetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      const issue = firstIssue(parsed.error);
      return jsonError(issue.message, 400, { fields: issue.fields });
    }
    if (!(await rateLimit(`reset:${clientIp(request)}`, 10, 15 * 60 * 1000))) {
      return jsonError(
        "Too many attempts. Please try again in a few minutes.",
        429,
      );
    }
    const digest = createHash("sha256")
      .update(parsed.data.token.toLowerCase())
      .digest("hex");
    const { users } = await collections();
    const user = await users.findOne({
      resetDigest: digest,
      resetUntil: { $gt: new Date() },
    });
    if (!user) {
      return jsonError(
        "This reset link is invalid or has expired. Request a new one.",
        400,
      );
    }
    const now = new Date();
    const passwordHash = await hashPassword(parsed.data.password);
    const update = await users.updateOne(
      { _id: user._id, resetDigest: digest, resetUntil: { $gt: now } },
      {
        $set: { passwordHash, updatedAt: now },
        $unset: { resetDigest: "", resetUntil: "" },
      },
    );
    if (!update.modifiedCount)
      return jsonError("Reset link no longer valid", 400);
    await invalidateUserSessions(user._id);
    return jsonOk({ ok: true });
  } catch (error) {
    console.error(
      "[khidmat] reset-password failed",
      error instanceof Error ? error.name : "unknown",
    );
    return jsonError(
      "Could not reset your password right now. Please try again.",
      503,
    );
  }
}
