export type GoogleClaims = {
  uid: string;
  email: string;
  name?: string;
  picture?: string;
};

/**
 * Verify a Firebase ID token from the Authorization header.
 * Only verified Google-provider tokens are accepted.
 */
export async function verifyGoogle(
  request: Request,
): Promise<GoogleClaims | Response> {
  const header = request.headers.get("authorization");
  const token = header?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) {
    return Response.json(
      { error: "Sign in with Google to continue." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  if (!projectId) {
    return Response.json(
      { error: "Google sign-in is not configured on the server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let stage = "import app";
  try {
    const { getApps, initializeApp } = await import("firebase-admin/app");
    stage = "import auth";
    const { getAuth } = await import("firebase-admin/auth");
    stage = "initialize app";
    const app =
      getApps().find((existing) => existing.name === projectId) ??
      initializeApp({ projectId }, projectId);
    stage = "verify token";
    const claims = await getAuth(app).verifyIdToken(token).catch(() => null);
    stage = "read claims";
    if (!claims) {
      return Response.json(
        { error: "Your Google session expired. Sign in again." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    const provider = claims.firebase?.sign_in_provider;
    if (provider !== "google.com" || !claims.email_verified || !claims.email?.trim()) {
      return Response.json(
        { error: "Use a verified Google account to sign in." },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    return {
      uid: claims.uid,
      email: claims.email.trim().toLowerCase(),
      name: typeof claims.name === "string" ? claims.name : undefined,
      picture: typeof claims.picture === "string" ? claims.picture : undefined,
    };
  } catch {
    console.error("Google verification failed at", stage);
    return Response.json(
      { error: "Unable to verify your Google session. Try again." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
