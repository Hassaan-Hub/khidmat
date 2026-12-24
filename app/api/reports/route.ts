import { ObjectId } from "mongodb";
import { collections } from "@/lib/db";
import { jsonError, jsonOk, readJson } from "@/lib/http";
import { route } from "@/lib/route";
import { sameOrigin } from "@/lib/auth";
import { rateLimit } from "@/lib/rateLimit";
import { notifyAdmins } from "@/lib/notify";
import { isViewerAllowedForDelivery } from "@/lib/serializers";
import { viewerOf } from "@/lib/hydrate";
import { firstIssue, reportSchema } from "@/lib/validation";
import type { ReportDoc } from "@/models/types";

/** Report a problem with a donation, delivery or request. */
export const POST = route(async (request, auth) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const body = await readJson(request);
  if (!body) return jsonError("Expected a JSON request.", 415);
  const parsed = reportSchema.safeParse(body);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return jsonError(issue.message, 400, { fields: issue.fields });
  }
  if (!(await rateLimit(`report:${auth.user._id.toHexString()}`, 10, 60 * 60 * 1000))) {
    return jsonError("Too many reports submitted. Please try again later.", 429);
  }
  const data = parsed.data;
  const recordId = new ObjectId(data.relatedRecordId);
  const viewer = viewerOf(auth);
  const c = await collections();
  let allowed = false;

  if (data.relatedType === "DELIVERY") {
    const delivery = await c.deliveries.findOne({ _id: recordId });
    allowed = !!delivery && isViewerAllowedForDelivery(delivery, viewer);
    if (delivery && allowed) {
      await c.deliveries.updateOne(
        { _id: recordId },
        {
          $push: {
            statusHistory: {
              status: "REPORTED",
              at: new Date(),
              by: auth.user._id,
              note: data.category,
            },
          },
        },
      );
    }
  } else if (data.relatedType === "DONATION") {
    const donation = await c.donations.findOne({ _id: recordId });
    allowed =
      !!donation &&
      (viewer.role === "ADMIN" ||
        donation.donorId.toHexString() === viewer.userId ||
        donation.volunteerId?.toHexString() === viewer.userId);
  } else if (data.relatedType === "REQUEST") {
    const assistance = await c.requests.findOne({ _id: recordId });
    allowed =
      !!assistance &&
      (viewer.role === "ADMIN" || assistance.receiverId.toHexString() === viewer.userId);
  }
  if (!allowed) return jsonError("You cannot report this record.", 403);

  const report: ReportDoc = {
    _id: new ObjectId(),
    reportedBy: auth.user._id,
    relatedRecordId: recordId,
    relatedType: data.relatedType,
    category: data.category,
    description: data.description,
    status: "OPEN",
    createdAt: new Date(),
  };
  await c.reports.insertOne(report);
  await notifyAdmins(
    "ADMIN_MESSAGE",
    "New issue report",
    `${data.category.replace(/_/g, " ").toLowerCase()} reported on a ${data.relatedType.toLowerCase()}. Review it in Reports.`,
    "/dashboard/admin/reports",
    report._id.toHexString(),
  );
  return jsonOk({ ok: true, reportId: report._id.toHexString() }, 201);
});
