import { ObjectId, type Filter } from "mongodb";
import { collections } from "@/lib/db";
import { escapeRegex, jsonError, jsonOk, paginate, readJson, searchParams } from "@/lib/http";
import { route } from "@/lib/route";
import { requireRole, sameOrigin } from "@/lib/auth";
import { rateLimit } from "@/lib/rateLimit";
import { notify, notifyAdmins } from "@/lib/notify";
import { validateDocumentDataUrl } from "@/lib/documents";
import { toGeoPoint } from "@/lib/donations";
import { hydrateRequests, viewerOf } from "@/lib/hydrate";
import { firstIssue, requestSchema } from "@/lib/validation";
import {
  REQUEST_STATUSES,
  type PrivateDocument,
  type RequestDoc,
  type RequestStatus,
  type RequestType,
} from "@/models/types";

/** List requests: receivers see their own, administrators see everything. */
export const GET = route(async (request, auth) => {
  if (auth.role !== "ADMIN" && auth.role !== "RECEIVER") {
    return jsonError("You do not have permission to view assistance requests.", 403);
  }
  const params = searchParams(request);
  const { page, limit, skip } = paginate(params, 10, 50);
  const filter: Filter<RequestDoc> = {};
  if (auth.role !== "ADMIN") filter.receiverId = auth.user._id;
  const type = params.get("type");
  if (type === "FOOD" || type === "MEDICAL") filter.requestType = type as RequestType;
  const statuses = (params.get("status") ?? "")
    .split(",")
    .filter((s): s is RequestStatus => (REQUEST_STATUSES as readonly string[]).includes(s));
  if (statuses.length) filter.status = { $in: statuses };
  const area = params.get("area");
  if (area) filter.area = area;
  const search = params.get("search")?.trim();
  if (search) {
    const rx = new RegExp(escapeRegex(search.slice(0, 60)), "i");
    filter.$or = [{ area: rx }, { privateDescription: rx }, { requiredAssistance: rx }, { preferences: rx }];
  }
  const { requests } = await collections();
  const [docs, total] = await Promise.all([
    requests.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    requests.countDocuments(filter),
  ]);
  const items = await hydrateRequests(docs, viewerOf(auth), {
    assignedVolunteerId: auth.user._id.toHexString(),
  });
  return jsonOk({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

/** Create a private food or medical assistance request as a receiver. */
export const POST = route(async (request, auth) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const denied = requireRole(auth, "RECEIVER");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return jsonError("Expected a JSON request.", 415);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return jsonError(issue.message, 400, { fields: issue.fields });
  }
  if (!(await rateLimit(`request:create:${auth.user._id.toHexString()}`, 20, 60 * 60 * 1000))) {
    return jsonError("You are submitting requests too quickly. Please try again later.", 429);
  }
  const data = parsed.data;
  const now = new Date();
  if (data.requestType === "FOOD" && data.requiredDate && new Date(data.requiredDate).getTime() <= now.getTime()) {
    return jsonError("Choose a time for the food that is in the future.", 400, {
      fields: { requiredDate: "Choose a future date and time." },
    });
  }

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

  const requestId = new ObjectId();
  const doc: RequestDoc = {
    _id: requestId,
    receiverId: auth.user._id,
    requestType: data.requestType,
    familyMembers: data.requestType === "FOOD" ? data.familyMembers : undefined,
    requiredServings: data.requestType === "FOOD" ? data.requiredServings : undefined,
    preferences:
      data.requestType === "FOOD" ? data.preferences?.trim() || "Any suitable food" : undefined,
    dietaryRestrictions: data.dietaryRestrictions,
    requiredDate: data.requestType === "FOOD" && data.requiredDate ? new Date(data.requiredDate) : undefined,
    medicalCategory: data.requestType === "MEDICAL" ? data.medicalCategory : undefined,
    requiredAssistance: data.requestType === "MEDICAL" ? data.requiredAssistance : undefined,
    privateDescription: data.privateDescription || undefined,
    privateDocuments: documents,
    privateLocation: toGeoPoint(data.location, data.area),
    privateAddress: data.privateAddress,
    contactNumber: data.contactNumber,
    area: data.area,
    urgency: data.urgency,
    status: "SUBMITTED",
    createdAt: now,
    updatedAt: now,
  };
  const { requests } = await collections();
  await requests.insertOne(doc);

  const isMedical = doc.requestType === "MEDICAL";
  await notifyAdmins(
    "REQUEST_SUBMITTED",
    isMedical ? "New medical assistance request" : "New food assistance request",
    `${isMedical ? "Medical" : "Food"} request submitted in ${doc.area}${doc.urgency === "URGENT" ? " (urgent)" : ""}. Review it in the admin dashboard.`,
    isMedical ? "/dashboard/admin/requests?type=MEDICAL" : "/dashboard/admin/requests?type=FOOD",
    requestId.toHexString(),
  );
  await notify(
    auth.user._id,
    "REQUEST_SUBMITTED",
    "Your request has been received",
    isMedical
      ? "Our welfare team will review your medical assistance request privately."
      : "Our team will review your food assistance request. You will be notified once it is approved.",
    `/dashboard/receiver/requests/${requestId.toHexString()}`,
    requestId.toHexString(),
  );

  const [dto] = await hydrateRequests([doc], viewerOf(auth));
  return jsonOk({ request: dto }, 201);
});
