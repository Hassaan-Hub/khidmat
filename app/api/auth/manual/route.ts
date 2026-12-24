import { GET as me } from "../me/route";
import { POST as login } from "../login/route";
import { POST as signup } from "../signup/route";
import { POST as logout } from "../logout/route";
export async function GET(request: Request) {
  const response = await me(request);
  if (response.status === 401)
    return Response.json(
      { email: "" },
      { headers: { "Cache-Control": "no-store" } },
    );
  if (!response.ok) return response;
  const { user } = await response.json();
  return Response.json(
    { email: user.email },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(request: Request) {
  const action = (
    await request
      .clone()
      .json()
      .catch(() => null)
  )?.action;
  if (action === "signup") return signup(request);
  if (action === "login") return login(request);
  return Response.json(
    { error: "Refresh this page and try signing in again." },
    { status: 400 },
  );
}
export async function DELETE(request: Request) {
  return logout(request);
}
