import { collections } from "@/lib/db";
import { jsonError, jsonOk, parseObjectId, searchParams } from "@/lib/http";
import { route } from "@/lib/route";

type Params = { id: string };

/**
 * Restricted access to a private supporting document.
 * Only the request owner and administrators may read it; documents are
 * stored in MongoDB and never exposed through public URLs.
 */
export const GET = route<Params>(async (request, auth, params) => {
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Request not found.", 404);
  const index = Number.parseInt(searchParams(request).get("index") ?? "", 10);
  if (!Number.isInteger(index) || index < 0) return jsonError("Document not found.", 404);
  const { requests } = await collections();
  const doc = await requests.findOne(
    { _id: id },
    { projection: { receiverId: 1, privateDocuments: 1 } },
  );
  if (!doc) return jsonError("Request not found.", 404);
  const isOwner = doc.receiverId.toHexString() === auth.user._id.toHexString();
  if (!isOwner && auth.role !== "ADMIN") return jsonError("Request not found.", 404);
  const document = doc.privateDocuments?.[index];
  if (!document) return jsonError("Document not found.", 404);
  if (new Date(document.expiresAt).getTime() <= Date.now()) {
    return jsonError("This document has expired and was removed from active storage.", 410);
  }
  return jsonOk({
    name: document.name,
    mime: document.mime,
    dataUrl: document.dataUrl,
    uploadedAt: document.uploadedAt,
  });
});
