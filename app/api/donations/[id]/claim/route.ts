import { ObjectId } from "mongodb";
import { collections } from "@/lib/db";
import { jsonError, jsonOk, parseObjectId, readJson } from "@/lib/http";
import { route } from "@/lib/route";
import { requireRole, sameOrigin, volunteerStatusOf } from "@/lib/auth";
import { rateLimit } from "@/lib/rateLimit";
import { notify } from "@/lib/notify";
import { sweepExpired } from "@/lib/donations";
import { ACTIVE_DELIVERY_STATUSES, type DeliveryDoc } from "@/models/types";

type Params = { id: string };

/**
 * Claim a matched donation as a verified volunteer.
 * The donation is reserved atomically so two volunteers can never claim the
 * same pickup; the unique partial indexes on deliveries add a second guard.
 */
export const POST = route<Params>(async (incoming, auth, params) => {
  if (!sameOrigin(incoming)) return jsonError("Invalid request origin.", 403);
  const denied = requireRole(auth, "VOLUNTEER");
  if (denied) return denied;
  if (volunteerStatusOf(auth.user) !== "VERIFIED") {
    return jsonError(
      "Your volunteer account is pending verification. An administrator will verify you soon.",
      403,
      { code: "VOLUNTEER_NOT_VERIFIED" },
    );
  }
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Donation not found.", 404);
  if (!(await rateLimit(`claim:${auth.user._id.toHexString()}`, 30, 60 * 60 * 1000))) {
    return jsonError("Too many claim attempts. Please try again later.", 429);
  }

  const c = await collections();
  const now = new Date();
  await sweepExpired(now);
  const donation = await c.donations.findOne({ _id: id });
  if (!donation) return jsonError("Donation not found.", 404);
  if (donation.status === "AVAILABLE" || !donation.matchedRequestId) {
    return jsonError(
      "This donation is still waiting to be matched with a family. Check back shortly.",
      409,
      { code: "NOT_MATCHED" },
    );
  }
  if (donation.status !== "MATCHED") {
    return jsonError("This donation is no longer available to claim.", 409);
  }
  if (donation.availableUntil.getTime() <= now.getTime()) {
    return jsonError("This donation has expired.", 409);
  }

  const active = await c.deliveries.findOne(
    { volunteerId: auth.user._id, status: { $in: ACTIVE_DELIVERY_STATUSES } },
    { projection: { _id: 1 } },
  );
  if (active) {
    return jsonError(
      "You already have an active delivery. Complete it before claiming another pickup.",
      409,
      { code: "ACTIVE_DELIVERY_EXISTS" },
    );
  }

  const request = await c.requests.findOne({ _id: donation.matchedRequestId });
  if (
    !request ||
    request.status !== "MATCHED" ||
    request.matchedDonationId?.toHexString() !== id.toHexString()
  ) {
    return jsonError("The matched request is no longer available.", 409);
  }

  const claimed = await c.donations.findOneAndUpdate(
    {
      _id: id,
      status: "MATCHED",
      availableUntil: { $gt: now },
      matchedRequestId: donation.matchedRequestId,
      volunteerId: { $exists: false },
    },
    { $set: { status: "CLAIMED", volunteerId: auth.user._id, updatedAt: now } },
    { returnDocument: "after" },
  );
  if (!claimed) {
    return jsonError(
      "Another volunteer just claimed this pickup. Please choose another donation.",
      409,
      { code: "ALREADY_CLAIMED" },
    );
  }

  const deliveryId = new ObjectId();
  const delivery: DeliveryDoc = {
    _id: deliveryId,
    donationId: id,
    requestId: request._id,
    volunteerId: auth.user._id,
    donorId: donation.donorId,
    receiverId: request.receiverId,
    status: "CLAIMED",
    claimedAt: now,
    statusHistory: [{ status: "CLAIMED", at: now, by: auth.user._id }],
    createdAt: now,
    updatedAt: now,
  };
  try {
    await c.deliveries.insertOne(delivery);
    await c.requests.updateOne(
      { _id: request._id, status: "MATCHED" },
      { $set: { status: "ASSIGNED", updatedAt: now } },
    );
  } catch (error) {
    await c.donations.updateOne(
      { _id: id, status: "CLAIMED", volunteerId: auth.user._id },
      { $set: { status: "MATCHED", updatedAt: new Date() }, $unset: { volunteerId: "" } },
    );
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: number }).code === 11000) {
      return jsonError(
        "You already have an active delivery or this pickup was just claimed.",
        409,
      );
    }
    throw error;
  }

  const deliveryLink = `/dashboard/deliveries/${deliveryId.toHexString()}`;
  await notify(
    donation.donorId,
    "PICKUP_CLAIMED",
    "Your donation has been claimed",
    `${auth.user.name} will collect "${donation.title}". Follow the delivery for live status updates.`,
    deliveryLink,
    id.toHexString(),
  );
  await notify(
    request.receiverId,
    "VOLUNTEER_ASSIGNED",
    "A volunteer is on the way",
    `A verified volunteer has been assigned to collect your food request in ${request.area}.`,
    `/dashboard/receiver/requests/${request._id.toHexString()}`,
    request._id.toHexString(),
  );
  return jsonOk({ deliveryId: deliveryId.toHexString(), donationId: id.toHexString() }, 201);
});
