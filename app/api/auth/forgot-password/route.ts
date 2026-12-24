import { createHash, randomBytes } from "node:crypto";
import { collections, ensureIdentityIndexes } from "@/lib/db";
import { clientIp, jsonError, jsonOk, readJson } from "@/lib/http";
import { isGoogleUser, sameOrigin } from "@/lib/auth";
import { rateLimit } from "@/lib/rateLimit";
import { emailConfigured, sendPasswordResetEmail } from "@/lib/email";
import { firstIssue, forgotPasswordSchema } from "@/lib/validation";

const RESET_TTL_MS = 30 * 60 * 1000;

/** Request a password reset link. Never pretends an email was sent. */
export async function POST(request: Request) {
  try {
    await ensureIdentityIndexes();
    if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
    const body = await readJson(request);
    if (!body) return jsonError("Expected a JSON request.", 415);
    const parsed = forgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      const issue = firstIssue(parsed.error);
      return jsonError(issue.message, 400, { fields: issue.fields });
    }
    if (!(await rateLimit(`forgot:${clientIp(request)}`, 6, 15 * 60 * 1000))) {
      return jsonError("Too many reset requests. Please try again in a few minutes.", 429);
    }
    if (!emailConfigured()) {
      return jsonError(
        "Password reset email is not configured on this server yet. Ask the administrator to configure EMAIL_API_KEY and EMAIL_FROM.",
        503,
        { code: "EMAIL_NOT_CONFIGURED" },
      );
    }

    const { users } = await collections();
    const email = parsed.data.email.toLowerCase();
    const user = await users.findOne({ email });
    const generic = {
      ok: true,
      message: "If an account exists for that email, a password reset link is on its way.",
    };
    if (user && !isGoogleUser(user) && user.passwordHash) {
      const token = randomBytes(32).toString("hex");
      const digest = createHash("sha256").update(token).digest("hex");
      const now = new Date();
      await users.updateOne(
        { _id: user._id },
        { $set: { resetDigest: digest, resetUntil: new Date(now.getTime() + RESET_TTL_MS), updatedAt: now } },
      );
      const base = (process.env.APP_URL?.trim() || new URL(request.url).origin).replace(/\/$/, "");
      const sent = await sendPasswordResetEmail(email, user.name, `${base}/reset-password?token=${token}`);
      if (!sent) {
        await users.updateOne({ _id: user._id }, { $unset: { resetDigest: "", resetUntil: "" } });
        return jsonError("We could not send the reset email right now. Please try again shortly.", 502);
      }
    }
    return jsonOk(generic);
  } catch (error) {
    console.error("[khidmat] forgot-password failed",error instanceof Error?error.name:"unknown");
    return jsonError("Could not process your request right now. Please try again.", 503);
  }
}
