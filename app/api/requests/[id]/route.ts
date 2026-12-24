import { collections } from "@/lib/db";
import { jsonError, jsonOk, parseObjectId, readJson } from "@/lib/http";
import { route } from "@/lib/route";
import { sameOrigin } from "@/lib/auth";
import { validateDocumentDataUrl } from "@/lib/documents";
import { toGeoPoint } from "@/lib/donations";
import { hydrateRequests, viewerOf } from "@/lib/hydrate";
import { firstIssue, requestSchema } from "@/lib/validation";
import { ACTIVE_DELIVERY_STATUSES, type PrivateDocument, type RequestDoc } from "@/models/types";

type Params = { id: string };

/** View a single request: owner, administrator, or the currently assigned volunteer. */
export const GET = route<Params>(async (_request, auth, params) => {
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Request not found.", 404);
  const { requests, deliveries } = await collections();
  const request = await requests.findOne({ _id: id });
  if (!request) return jsonError("Request not found.", 404);
  const isOwner = request.receiverId.toHexString() === auth.user._id.toHexString();
  const isAdmin = auth.role === "ADMIN";
  let assigned = false;
  if (!isOwner && !isAdmin) {
    const delivery = await deliveries.findOne({
      requestId: id,
      volunteerId: auth.user._id,
      status: { $ne: "CANCELLED" },
    });
    assigned = !!delivery;
    if (!assigned) return jsonError("Request not found.", 404);
  }
  const [dto] = await hydrateRequests([request], viewerOf(auth), {
    assignedVolunteerId: assigned ? auth.user._id.toHexString() : undefined,
  });
  return jsonOk({ request: dto });
});

/** Edit or cancel an eligible request as its owner. */
export const PATCH = route<Params>(async (request, auth, params) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Request not found.", 404);
  const c = await collections();
  const existing = await c.requests.findOne({ _id: id });
  if (!existing || existing.receiverId.toHexString() !== auth.user._id.toHexString()) {
    return jsonError("Request not found.", 404);
  }
  const body = await readJson(request);
  if (!body) return jsonError("Expected a JSON request.", 415);
  const now = new Date();

  if (body.action === "cancel") {
    if (!["SUBMITTED", "UNDER_REVIEW", "APPROVED", "MATCHED"].includes(existing.status)) {
      return jsonError("This request can no longer be cancelled.", 409);
    }
    const activeDelivery = await c.deliveries.findOne({
      requestId: id,
      status: { $in: ACTIVE_DELIVERY_STATUSES },
    });
    if (activeDelivery) {
      return jsonError(
        "A volunteer is already delivering this request. Please contact support if it needs to be cancelled.",
        409,
      );
    }
    const updated = await c.requests.findOneAndUpdate(
      { _id: id, status: existing.status },
      { $set: { status: "CANCELLED", updatedAt: now } },
      { returnDocument: "after" },
    );
    if (!updated) return jsonError("This request changed state. Refresh and try again.", 409);
    if (existing.matchedDonationId) {
      await c.donations.updateOne(
        { _id: existing.matchedDonationId, status: "MATCHED", matchedRequestId: id },
        { $set: { status: "AVAILABLE", updatedAt: now }, $unset: { matchedRequestId: "" } },
      );
      await c.matches.updateMany(
        { donationId: existing.matchedDonationId, status: "RECOMMENDED" },
        { $set: { status: "DISMISSED", updatedAt: now } },
      );
    }
    const [dto] = await hydrateRequests([updated], viewerOf(auth));
    return jsonOk({ request: dto });
  }

  const editable =
    existing.requestType === "FOOD"
      ? existing.status === "APPROVED" && !existing.matchedDonationId
      : existing.status === "SUBMITTED" || existing.status === "UNDER_REVIEW";
  if (!editable) {
    return jsonError(
      existing.requestType === "FOOD"
        ? "This request can only be edited while it is approved and waiting for a match."
        : "This request can only be edited while it is waiting for review.",
      409,
    );
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return jsonError(issue.message, 400, { fields: issue.fields });
  }
  const data = parsed.data;
  if (data.requestType !== existing.requestType) {
    return jsonError("The assistance type of an existing request cannot be changed.", 400);
  }
  if (data.requestType === "FOOD" && data.requiredDate && new Date(data.requiredDate).getTime() <= now.getTime()) {
    return jsonError("Choose a time for the food that is in the future.", 400, {
      fields: { requiredDate: "Choose a future date and time." },
    });
  }

  const patch: Partial<RequestDoc> = {
    area: data.area,
    privateAddress: data.privateAddress,
    contactNumber: data.contactNumber,
    urgency: data.urgency,
    privateDescription: data.privateDescription || undefined,
    privateLocation: toGeoPoint(data.location, data.area),
    updatedAt: now,
  };
  if (data.requestType === "FOOD") {
    patch.familyMembers = data.familyMembers;
    patch.requiredServings = data.requiredServings;
    patch.preferences = data.preferences?.trim() || "Any suitable food";
    patch.dietaryRestrictions = data.dietaryRestrictions;
    patch.requiredDate = data.requiredDate ? new Date(data.requiredDate) : undefined;
  } else {
    patch.medicalCategory = data.medicalCategory;
    patch.requiredAssistance = data.requiredAssistance;
  }
  if (body.documents !== undefined) {
    const documents: PrivateDocument[] = [];
    for (const doc of data.documents) {
      const valid = validateDocumentDataUrl(doc.dataUrl);
      if (!valid) {
        return jsonError("Supporting documents must be JPG, PNG, WebP or PDF files under 2 MB.", 400);
      }
      documents.push({
        name: doc.name.slice(0, 120),
        mime: valid.mime,
        dataUrl: valid.dataUrl,
        uploadedAt: now,
        expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      });
    }
    patch.privateDocuments = documents;
  }

  const updated = await c.requests.findOneAndUpdate(
    { _id: id, status: existing.status },
    { $set: patch },
    { returnDocument: "after" },
  );
  if (!updated) return jsonError("This request changed state. Refresh and try again.", 409);
  const [dto] = await hydrateRequests([updated], viewerOf(auth));
  return jsonOk({ request: dto });
});

/** Delete a cancelled or rejected request (owner) or any request (admin). */
export const DELETE = route<Params>(async (request, auth, params) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Request not found.", 404);
  const c = await collections();
  const existing = await c.requests.findOne({ _id: id });
  if (!existing) return jsonError("Request not found.", 404);
  const isOwner = existing.receiverId.toHexString() === auth.user._id.toHexString();
  const isAdmin = auth.role === "ADMIN";
  if (!isOwner && !isAdmin) return jsonError("Request not found.", 404);
  if (!isAdmin && !["CANCELLED", "REJECTED"].includes(existing.status)) {
    return jsonError("Only cancelled or rejected requests can be deleted.", 409);
  }
  const delivery = await c.deliveries.findOne({
    requestId: id,
    status: { $in: [...ACTIVE_DELIVERY_STATUSES, "DELIVERED", "CONFIRMED"] },
  });
  if (delivery) {
    return jsonError("Requests with a delivery record cannot be deleted.", 409);
  }
  const now = new Date();
  await c.requests.deleteOne({ _id: id });
  if (existing.matchedDonationId) {
    await c.donations.updateOne(
      { _id: existing.matchedDonationId, status: "MATCHED", matchedRequestId: id },
      { $set: { status: "AVAILABLE", updatedAt: now }, $unset: { matchedRequestId: "" } },
    );
  }
  return jsonOk({ ok: true });
});
