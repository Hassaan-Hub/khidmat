import { collections } from "@/lib/db";
import { jsonError, jsonOk, parseObjectId } from "@/lib/http";
import { route } from "@/lib/route";
import { sameOrigin } from "@/lib/auth";
import { notify } from "@/lib/notify";
import { hydrateDeliveries, viewerOf } from "@/lib/hydrate";

type Params = { id: string };

/** Receiver confirms receipt. This completes the assistance request. */
export const POST = route<Params>(async (request, auth, params) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Delivery not found.", 404);
  const { deliveries, requests } = await collections();
  const delivery = await deliveries.findOne({ _id: id });
  if (!delivery || delivery.receiverId.toHexString() !== auth.user._id.toHexString()) {
    return jsonError("Delivery not found.", 404);
  }
  if (delivery.status === "CONFIRMED") {
    return jsonError("You have already confirmed this delivery.", 409);
  }
  if (delivery.status !== "DELIVERED") {
    return jsonError("You can confirm receipt once the volunteer marks the delivery as delivered.", 409);
  }
  const now = new Date();
  const updated = await deliveries.findOneAndUpdate(
    { _id: id, receiverId: auth.user._id, status: "DELIVERED" },
    {
      $set: { status: "CONFIRMED", confirmedAt: now, updatedAt: now },
      $push: { statusHistory: { status: "CONFIRMED", at: now, by: auth.user._id } },
    },
    { returnDocument: "after" },
  );
  if (!updated) return jsonError("This delivery was just updated. Refresh and try again.", 409);
  await requests.updateOne(
    { _id: delivery.requestId },
    { $set: { status: "COMPLETED", updatedAt: now } },
  );
  await notify(
    delivery.volunteerId,
    "DELIVERY_CONFIRMED",
    "Delivery confirmed",
    "The family confirmed receiving the delivery. Thank you for volunteering.",
    `/dashboard/deliveries/${id.toHexString()}`,
    id.toHexString(),
  );
  await notify(
    delivery.donorId,
    "DELIVERY_CONFIRMED",
    "Your donation reached a family",
    "The family confirmed receiving your donation. Your kindness is now part of Khidmat's impact.",
    `/dashboard/deliveries/${id.toHexString()}`,
    id.toHexString(),
  );
  const [dto] = await hydrateDeliveries([updated], viewerOf(auth));
  return jsonOk({ delivery: dto });
});
