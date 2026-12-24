import { collections } from "@/lib/db";
import { jsonError, jsonOk, parseObjectId, readJson } from "@/lib/http";
import { route } from "@/lib/route";
import { sameOrigin } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { hydrateDeliveries, viewerOf } from "@/lib/hydrate";
import { ACTIVE_DELIVERY_STATUSES } from "@/models/types";

type Params = { id: string };

/**
 * Cancel a delivery assignment. The assigned volunteer may cancel while the
 * delivery is still CLAIMED; an administrator may override any active
 * assignment with a recorded reason.
 */
export const POST = route<Params>(async (request, auth, params) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Delivery not found.", 404);
  const body = (await readJson(request)) ?? {};
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";
  const { deliveries } = await collections();
  const delivery = await deliveries.findOne({ _id: id });
  if (!delivery) return jsonError("Delivery not found.", 404);

  const isAdmin = auth.role === "ADMIN";
  const isAssigned = delivery.volunteerId.toHexString() === auth.user._id.toHexString();
  if (!isAdmin && !isAssigned) {
    return jsonError("You do not have permission to cancel this delivery.", 403);
  }
  if (!isAdmin && delivery.status !== "CLAIMED") {
    return jsonError("Once a pickup is collected it cannot be cancelled. Report an issue instead.", 409);
  }
  if (!ACTIVE_DELIVERY_STATUSES.includes(delivery.status)) {
    return jsonError("This delivery is no longer active.", 409);
  }
  const now = new Date();
  const updated = await deliveries.findOneAndUpdate(
    { _id: id, status: delivery.status },
    {
      $set: {
        status: "CANCELLED",
        cancelledAt: now,
        cancelReason: reason || undefined,
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: "CANCELLED",
          at: now,
          by: auth.user._id,
          note: reason || undefined,
        },
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) return jsonError("This delivery was just updated. Refresh and try again.", 409);

  const c = await collections();
  await c.donations.updateOne(
    { _id: delivery.donationId, status: { $in: ["CLAIMED", "PICKED_UP", "IN_TRANSIT"] } },
    { $set: { status: "MATCHED", updatedAt: now }, $unset: { volunteerId: "" } },
  );
  await c.requests.updateOne(
    { _id: delivery.requestId, status: { $in: ["ASSIGNED", "IN_TRANSIT"] } },
    { $set: { status: "MATCHED", updatedAt: now } },
  );

  await notify(
    delivery.donorId,
    "ASSIGNMENT_CANCELLED",
    "Volunteer assignment cancelled",
    "The pickup is back in the matching pool and another verified volunteer will be assigned soon.",
    `/dashboard/donor/donations`,
    delivery.donationId.toHexString(),
  );
  await notify(
    delivery.receiverId,
    "ASSIGNMENT_CANCELLED",
    "We are finding another volunteer",
    "The previous volunteer assignment was cancelled. Your request is still matched and we are arranging another volunteer.",
    `/dashboard/receiver/requests/${delivery.requestId.toHexString()}`,
    delivery.requestId.toHexString(),
  );
  if (isAdmin) {
    await audit(auth.user._id, "DELIVERY_CANCELLED", "DELIVERY", id.toHexString(), reason || "Administrative override");
  }
  const [dto] = await hydrateDeliveries([updated], viewerOf(auth));
  return jsonOk({ delivery: dto });
});
