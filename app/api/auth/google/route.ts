import { verifyGoogle } from "../../../../lib/verifyGoogle";
import { MongoServerError } from "mongodb";
import { syncGoogleUser } from "../../../../models/User";

export async function POST(request: Request) {
  const claims = await verifyGoogle(request);
  if (claims instanceof Response) return claims;

  try {
    const user = await syncGoogleUser(claims.uid, claims.email, claims.name);
    if (!user) throw new Error("Missing user");
    return Response.json({ id: user._id.toHexString(), name: user.name, email: user.email });
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000)
      return Response.json({ error: "This email already belongs to another account." }, { status: 409 });
    return Response.json({ error: "Couldn’t save your account in MongoDB. Try again." }, { status: 503 });
  }
}
