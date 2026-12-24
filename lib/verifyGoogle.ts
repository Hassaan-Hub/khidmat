import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

export async function verifyGoogle(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return Response.json({ error: "Firebase ID token required." }, { status: 401 });
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  if (!projectId) return Response.json({ error: "Firebase project ID is missing." }, { status: 503 });

  const app = getApps().find(app => app.name === projectId) ?? initializeApp({ projectId }, projectId);
  const claims = await getAuth(app).verifyIdToken(token).catch(() => null);
  if (!claims) return Response.json({ error: "Sign in again with Google." }, { status: 401 });
  if (claims.firebase.sign_in_provider !== "google.com" || !claims.email_verified || !claims.email?.trim())
    return Response.json({ error: "Use a verified Google email." }, { status: 403 });
  return claims;
}
