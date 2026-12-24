import { collections } from "@/lib/db";
import { jsonError, jsonOk, parseObjectId } from "@/lib/http";
import { route } from "@/lib/route";
import { sameOrigin } from "@/lib/auth";
import { notify } from "@/lib/notify";
import { hydrateDonations, viewerOf } from "@/lib/hydrate";

type Params = { id: string };

/** Cancel a donation that has not been picked up yet (owner or admin). */
export const POST = route<Params>(async (request, auth, params) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Donation not found.", 404);
  const c = await collections();
  const donation = await c.donations.findOne({ _id: id });
  if (!donation) return jsonError("Donation not found.", 404);
  const isOwner = donation.donorId.toHexString() === auth.user._id.toHexString();
  if (!isOwner && auth.role !== "ADMIN") {
    return jsonError("You do not have permission to cancel this donation.", 403);
  }
  if (!["AVAILABLE", "MATCHED"].includes(donation.status)) {
    return jsonError(
      "This donation can no longer be cancelled here. Cancel the active delivery assignment first.",
      409,
    );
  }
  const now = new Date();
  const updated = await c.donations.findOneAndUpdate(
    { _id: id, status: donation.status },
    { $set: { status: "CANCELLED", updatedAt: now } },
    { returnDocument: "after" },
  );
  if (!updated) return jsonError("This donation changed state. Refresh and try again.", 409);

  if (donation.matchedRequestId) {
    const released = await c.requests.findOneAndUpdate(
      { _id: donation.matchedRequestId, status: "MATCHED", matchedDonationId: id },
      { $set: { status: "APPROVED", updatedAt: now }, $unset: { matchedDonationId: "" } },
      { returnDocument: "after" },
    );
    if (released) {
      await notify(
        released.receiverId,
        "ADMIN_MESSAGE",
        "A matched donation was cancelled",
        `The donation matched to your request in ${released.area} was cancelled by the donor. Your request is back in the matching pool.`,
        `/dashboard/receiver/requests/${released._id.toHexString()}`,
        released._id.toHexString(),
      );
    }
  }
  await c.matches.updateMany(
    { donationId: id, status: "RECOMMENDED" },
    { $set: { status: "DISMISSED", updatedAt: now } },
  );
  const [detail] = await hydrateDonations([updated], viewerOf(auth));
  return jsonOk({ donation: detail });
});
