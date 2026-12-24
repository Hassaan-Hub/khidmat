/**
 * Password-reset email delivery through the Resend HTTP API.
 * Never pretends to succeed: returns false when email is not configured
 * or the provider rejects the request.
 */
export function emailConfigured(): boolean {
  return !!(process.env.EMAIL_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

export async function sendPasswordResetEmail(
  to: string,
  name: string,
  resetUrl: string,
): Promise<boolean> {
  const key = process.env.EMAIL_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!key || !from) return false;
  const safeName = escapeHtml(name);
  const safeUrl = escapeHtml(resetUrl);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: "Reset your Khidmat password",
        html: `
          <div style="font-family:Inter,Arial,sans-serif;color:#0f172a;line-height:1.6">
            <h2 style="color:#065f46;margin:0 0 12px">Reset your Khidmat password</h2>
            <p>Assalam-o-Alaikum ${safeName},</p>
            <p>We received a request to reset your password. This link is valid for 30 minutes and can be used once.</p>
            <p><a href="${safeUrl}" style="display:inline-block;background:#059669;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Reset password</a></p>
            <p style="color:#64748b;font-size:13px">If you did not request this, you can safely ignore this email. Link: ${safeUrl}</p>
          </div>`,
      }),
      signal: AbortSignal.timeout(10000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
