import { collections } from "@/lib/db";
import { jsonError, jsonOk, parseObjectId, readJson } from "@/lib/http";
import { optionalAuthRoute, route } from "@/lib/route";
import { sameOrigin } from "@/lib/auth";
import { uploadImage } from "@/lib/cloudinary";
import { sweepExpired, toGeoPoint, validateDonationTimes } from "@/lib/donations";
import { hydrateDonations, viewerOf } from "@/lib/hydrate";
import { donationUpdateSchema, firstIssue } from "@/lib/validation";
import type { DonationDoc } from "@/models/types";

type Params = { id: string };

/** Public detail view; private pickup details are only added for authorized viewers. */
export const GET = optionalAuthRoute<Params>(async (_request, auth, params) => {
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Donation not found.", 404);
  await sweepExpired();
  const { donations } = await collections();
  const donation = await donations.findOne({ _id: id });
  if (!donation) return jsonError("Donation not found.", 404);
  const [detail] = await hydrateDonations([donation], viewerOf(auth));
  return jsonOk({ donation: detail });
});

/** Edit an available donation (owner or admin). */
export const PATCH = route<Params>(async (request, auth, params) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Donation not found.", 404);
  const { donations } = await collections();
  const existing = await donations.findOne({ _id: id });
  if (!existing) return jsonError("Donation not found.", 404);
  const isOwner = existing.donorId.toHexString() === auth.user._id.toHexString();
  if (!isOwner && auth.role !== "ADMIN") {
    return jsonError("You do not have permission to edit this donation.", 403);
  }
  if (existing.status !== "AVAILABLE") {
    return jsonError("Only available donations can be edited. Cancel and repost if plans changed.", 409);
  }
  if (new Date(existing.availableUntil).getTime() <= Date.now()) {
    return jsonError("This donation has expired and can no longer be edited.", 409);
  }
  const body = await readJson(request);
  if (!body) return jsonError("Expected a JSON request.", 415);
  const parsed = donationUpdateSchema.safeParse(body);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return jsonError(issue.message, 400, { fields: issue.fields });
  }
  const data = parsed.data;
  const now = new Date();
  const area = data.area ?? existing.area;
  const timeError = validateDonationTimes(
    {
      preparationTime:
        data.preparationTime !== undefined ? data.preparationTime : existing.preparationTime ?? null,
      pickupStart: data.pickupStart ?? existing.pickupStart,
      pickupDeadline: data.pickupDeadline ?? existing.pickupDeadline,
      availableUntil: data.availableUntil ?? existing.availableUntil,
    },
    now,
  );
  if (timeError) {
    return jsonError(timeError.message, 400, { fields: { [timeError.field]: timeError.message } });
  }

  const patch: Partial<DonationDoc> = { updatedAt: now };
  if (data.title !== undefined) patch.title = data.title;
  if (data.description !== undefined) patch.description = data.description;
  if (data.category !== undefined) patch.category = data.category;
  if (data.quantity !== undefined) patch.quantity = data.quantity;
  if (data.unit !== undefined) patch.unit = data.unit;
  if (data.servings !== undefined) patch.servings = data.servings;
  if (data.preparationTime !== undefined) {
    patch.preparationTime = data.preparationTime ? new Date(data.preparationTime) : undefined;
  }
  if (data.pickupStart !== undefined) patch.pickupStart = new Date(data.pickupStart);
  if (data.pickupDeadline !== undefined) patch.pickupDeadline = new Date(data.pickupDeadline);
  if (data.availableUntil !== undefined) patch.availableUntil = new Date(data.availableUntil);
  if (data.area !== undefined) patch.area = data.area;
  if (data.pickupAddress !== undefined) patch.pickupAddress = data.pickupAddress;
  if (data.contactNumber !== undefined) patch.contactNumber = data.contactNumber;
  if (data.packaging !== undefined) patch.packaging = data.packaging || undefined;
  if (data.dietaryInformation !== undefined) patch.dietaryInformation = data.dietaryInformation || undefined;
  if (data.specialInstructions !== undefined) patch.specialInstructions = data.specialInstructions || undefined;
  if (body.allergens !== undefined) patch.allergens = data.allergens ?? [];
  if (body.allergensSpecified !== undefined || body.allergens !== undefined) {
    patch.allergensSpecified = !!data.allergensSpecified || (data.allergens?.length ?? 0) > 0;
  }
  if (data.location !== undefined) {
    patch.pickupLocation = toGeoPoint(data.location, area);
  }

  if (body.images !== undefined && data.images) {
    if (data.images.length > 4) return jsonError("Too many images.", 400);
    const images: string[] = [];
    for (const image of data.images) {
      if (image.startsWith("data:")) {
        try {
          const uploaded = await uploadImage(image, "khidmat/donations", 3 * 1024 * 1024);
          images.push(uploaded.url);
        } catch {
          return jsonError("One of the food photos could not be uploaded. Try a smaller image.", 400);
        }
      } else if (image.startsWith("https://res.cloudinary.com/")) {
        images.push(image);
      }
    }
    patch.images = images;
  }

  const updated = await donations.findOneAndUpdate(
    { _id: id, status: "AVAILABLE" },
    { $set: patch },
    { returnDocument: "after" },
  );
  if (!updated) return jsonError("This donation can no longer be edited.", 409);
  const [detail] = await hydrateDonations([updated], viewerOf(auth));
  return jsonOk({ donation: detail });
});

/** Delete an eligible donation (never one with an active or completed delivery). */
export const DELETE = route<Params>(async (request, auth, params) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Donation not found.", 404);
  const { donations, deliveries, requests, matches } = await collections();
  const existing = await donations.findOne({ _id: id });
  if (!existing) return jsonError("Donation not found.", 404);
  const isOwner = existing.donorId.toHexString() === auth.user._id.toHexString();
  if (!isOwner && auth.role !== "ADMIN") {
    return jsonError("You do not have permission to delete this donation.", 403);
  }
  if (!["AVAILABLE", "EXPIRED", "CANCELLED"].includes(existing.status)) {
    return jsonError(
      "Donations with an active or completed delivery cannot be deleted. Cancel the assignment first.",
      409,
    );
  }
  const activeDelivery = await deliveries.findOne({
    donationId: id,
    status: { $in: ["CLAIMED", "PICKED_UP", "IN_TRANSIT"] },
  });
  if (activeDelivery) {
    return jsonError("This donation is linked to an active delivery and cannot be deleted.", 409);
  }
  const now = new Date();
  await donations.deleteOne({ _id: id });
  if (existing.matchedRequestId) {
    await requests.updateOne(
      { _id: existing.matchedRequestId, status: "MATCHED", matchedDonationId: id },
      { $set: { status: "APPROVED", updatedAt: now }, $unset: { matchedDonationId: "" } },
    );
  }
  await matches.updateMany(
    { donationId: id, status: "RECOMMENDED" },
    { $set: { status: "DISMISSED", updatedAt: now } },
  );
  return jsonOk({ ok: true });
});
