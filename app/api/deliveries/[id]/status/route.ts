import { collections } from "@/lib/db";
import { jsonError, jsonOk, parseObjectId, readJson } from "@/lib/http";
import { route } from "@/lib/route";
import { sameOrigin } from "@/lib/auth";
import { notify } from "@/lib/notify";
import { hydrateDeliveries, viewerOf } from "@/lib/hydrate";
import { deliveryStatusSchema, firstIssue } from "@/lib/validation";
import type { DeliveryDoc, DeliveryStatus, DonationStatus } from "@/models/types";

type Params = { id: string };

const TRANSITIONS: Record<
  "PICKED_UP" | "IN_TRANSIT" | "DELIVERED",
  { from: DeliveryStatus; field: "pickedUpAt" | "deliveryStartedAt" | "deliveredAt"; donation: DonationStatus }
> = {
  PICKED_UP: { from: "CLAIMED", field: "pickedUpAt", donation: "PICKED_UP" },
  IN_TRANSIT: { from: "PICKED_UP", field: "deliveryStartedAt", donation: "IN_TRANSIT" },
  DELIVERED: { from: "IN_TRANSIT", field: "deliveredAt", donation: "DELIVERED" },
};

/** Advance an assigned delivery: CLAIMED → PICKED_UP → IN_TRANSIT → DELIVERED. */
export const PATCH = route<Params>(async (request, auth, params) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Delivery not found.", 404);
  const body = await readJson(request);
  if (!body) return jsonError("Expected a JSON request.", 415);
  const parsed = deliveryStatusSchema.safeParse(body);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return jsonError(issue.message, 400, { fields: issue.fields });
  }
  const target = parsed.data.status;
  const rule = TRANSITIONS[target];
  const { deliveries } = await collections();
  const delivery = await deliveries.findOne({ _id: id });
  if (!delivery) return jsonError("Delivery not found.", 404);
  if (delivery.volunteerId.toHexString() !== auth.user._id.toHexString()) {
    return jsonError("Only the assigned volunteer can update this delivery.", 403);
  }
  if (delivery.status !== rule.from) {
    return jsonError(
      `This delivery is currently ${delivery.status.toLowerCase().replace(/_/g, " ")} and cannot move to ${target.toLowerCase().replace(/_/g, " ")}.`,
      409,
    );
  }
  const now = new Date();
  const updated = await deliveries.findOneAndUpdate(
    { _id: id, volunteerId: auth.user._id, status: rule.from },
    {
      $set: { status: target, [rule.field]: now, updatedAt: now },
      $push: {
        statusHistory: {
          status: target,
          at: now,
          by: auth.user._id,
          note: parsed.data.note?.slice(0, 300),
        },
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) return jsonError("This delivery was just updated. Refresh and try again.", 409);

  const c = await collections();
  await c.donations.updateOne(
    { _id: delivery.donationId },
    { $set: { status: rule.donation, updatedAt: now } },
  );
  if (target === "IN_TRANSIT") {
    await c.requests.updateOne(
      { _id: delivery.requestId, status: "ASSIGNED" },
      { $set: { status: "IN_TRANSIT", updatedAt: now } },
    );
  }

  const link = `/dashboard/deliveries/${id.toHexString()}`;
  const donation = await c.donations.findOne(
    { _id: delivery.donationId },
    { projection: { title: 1 } },
  );
  const title = donation?.title ?? "your donation";
  if (target === "PICKED_UP") {
    await notify(
      delivery.donorId,
      "FOOD_COLLECTED",
      "Your donation has been collected",
      `${auth.user.name} has collected "${title}". The delivery is now in progress.`,
      link,
      id.toHexString(),
    );
    await notify(
      delivery.receiverId,
      "FOOD_COLLECTED",
      "Your food has been collected",
      "The volunteer has collected your food and will start the delivery shortly.",
      `/dashboard/receiver/requests/${delivery.requestId.toHexString()}`,
      delivery.requestId.toHexString(),
    );
  } else if (target === "IN_TRANSIT") {
    await notify(
      delivery.receiverId,
      "DELIVERY_STARTED",
      "Your food is on the way",
      "The volunteer has started the delivery. Keep your phone nearby.",
      `/dashboard/receiver/requests/${delivery.requestId.toHexString()}`,
      delivery.requestId.toHexString(),
    );
    await notify(
      delivery.donorId,
      "DELIVERY_STARTED",
      "Delivery started",
      `"${title}" is on its way to the matched family.`,
      link,
      id.toHexString(),
    );
  } else if (target === "DELIVERED") {
    await notify(
      delivery.receiverId,
      "DELIVERY_COMPLETED",
      "Your delivery has arrived",
      "Please confirm that you received your food so the volunteer and donor are notified.",
      `/dashboard/receiver/requests/${delivery.requestId.toHexString()}`,
      delivery.requestId.toHexString(),
    );
    await notify(
      delivery.donorId,
      "DELIVERY_COMPLETED",
      "Your donation was delivered",
      `"${title}" has been delivered. Thank you for sharing.`,
      link,
      id.toHexString(),
    );
  }

  const [dto] = await hydrateDeliveries([updated], viewerOf(auth));
  return jsonOk({ delivery: dto });
});

export type { DeliveryDoc };
