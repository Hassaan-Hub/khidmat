import {
  foodTypes,
  needs,
  restrictions,
  compatible,
} from "../../../lib/boardFood";
import { foodImage } from "../../../lib/foodImage";
import { centres, distance } from "../../../lib/boardAreas";
import { matchFood } from "../../../lib/matching";
import {
  currentUser,
  effectiveRole,
  volunteerStatusOf,
} from "../../../lib/auth";
import { database } from "../../../lib/mongodb";
import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";

const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });
const clean = (s: unknown) =>
  typeof s === "string" ? s.trim().slice(0, 300) : "";

async function handle(req: Request) {
  const auth = await currentUser(req);
  if (auth instanceof Response) return auth;
  try {
    const db = await database();
    const people = db.collection("users");
    const user = auth.user;
    if (!user || user.isSuspended) return fail("Account unavailable", 403);
    const owner = String(user._id);
    const records = db.collection("assistance");
    await records.createIndex(
      { volunteer: 1 },
      {
        name: "one_trip_at_a_time",
        unique: true,
        partialFilterExpression: {
          state: { $in: ["Claimed", "Picked up", "In transit"] },
          volunteer: { $exists: true },
        },
      },
    );
    await records.createIndex({ requestId: 1 }, { unique: true, sparse: true });
    const body = req.method === "POST" ? await req.json() : {};
    const admin = effectiveRole(user) === "ADMIN";
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      (body.action !== undefined && typeof body.action !== "string")
    )
      return fail("Invalid form");
    const role = admin
      ? "Admin"
      : (
          {
            DONOR: "Donor",
            RECEIVER: "Receiver",
            VOLUNTEER: "Volunteer",
          } as Record<string, string>
        )[effectiveRole(user) ?? ""];
    const inbox = db.collection("khidmatInbox");
    if (body.action === "read" || body.action === "clear") {
      await inbox.updateOne(
        { _id: user._id },
        {
          $set:
            body.action === "read"
              ? { readAt: new Date() }
              : { clearedAt: new Date(), readAt: new Date() },
        },
        { upsert: true },
      );
      return Response.json({ ok: true });
    }
    if (body.action === "suspend" || body.action === "restore") {
      if (role !== "Admin") return fail("Admin access required", 403);
      if (
        typeof body.id !== "string" ||
        !ObjectId.isValid(body.id) ||
        body.id === owner ||
        !clean(body.reason)
      )
        return fail("Choose another account and enter a reason");
      const target = await people.findOne({ _id: new ObjectId(body.id) });
      if (
        !target ||
        target.role === "ADMIN" ||
        target.email.toLowerCase() ===
          process.env.KHIDMAT_ADMIN_EMAIL?.trim().toLowerCase()
      )
        return fail("Protected account", 403);
      const suspend = body.action === "suspend";
      if (
        suspend &&
        (await records.findOne({
          volunteer: body.id,
          state: { $in: ["Claimed", "Picked up", "In transit"] },
        }))
      )
        return fail("Resolve active delivery before suspension.", 409);
      await people.updateOne({ _id: target._id }, {
        $set: {
          isSuspended: suspend,
          ...(suspend
            ? {
                verifiedVolunteer: false,
                volunteerStatus: "PENDING",
                isVerified: false,
              }
            : {}),
        },
        $push: {
          moderation: {
            $each: [
              {
                actor: owner,
                at: new Date(),
                action: body.action,
                reason: clean(body.reason),
              },
            ],
            $slice: -50,
          },
        },
      } as import("mongodb").Document);
      if (suspend)
        await db.collection("sessions").deleteMany({ userId: target._id });
      return Response.json({ ok: true });
    }
    const accounts =
      role === "Admin"
        ? await people
            .find(
              { _id: { $ne: user._id } },
              {
                projection: {
                  name: 1,
                  email: 1,
                  khidmatRole: 1,
                  role: 1,
                  isSuspended: 1,
                  moderation: { $slice: -1 },
                },
              },
            )
            .sort({ _id: -1 })
            .limit(200)
            .toArray()
        : [];
    if (body.action === "verify" || body.action === "revoke") {
      if (role !== "Admin") return fail("Admin access required", 403);
      if (typeof body.id !== "string" || !ObjectId.isValid(body.id))
        return fail("Invalid volunteer");
      if (
        body.action === "revoke" &&
        (await records.findOne({
          volunteer: body.id,
          state: { $in: ["Claimed", "Picked up", "In transit"] },
        }))
      )
        return fail(
          "Resolve this active delivery before revoking access.",
          409,
        );
      const result = await people.updateOne(
        {
          _id: new ObjectId(body.id),
          $or: [{ role: "VOLUNTEER" }, { khidmatRole: "Volunteer" }],
        },
        {
          $set: {
            verifiedVolunteer: body.action === "verify",
            volunteerStatus: body.action === "verify" ? "VERIFIED" : "PENDING",
            isVerified: body.action === "verify",
            reviewedAt: new Date(),
            reviewer: owner,
          },
        },
      );
      if (!result.matchedCount) return fail("Volunteer missing", 404);
      return Response.json({ ok: true });
    }
    if (role === "Volunteer" && volunteerStatusOf(user) !== "VERIFIED") {
      if (body.action) return fail("Volunteer approval required", 403);
      return Response.json({ role, waiting: true, rows: [] });
    }
    const reports = db.collection("khidmatReports");
    if (body.action === "report") {
      if (
        typeof body.id !== "string" ||
        !ObjectId.isValid(body.id) ||
        !clean(body.reason)
      )
        return fail("Report details required");
      const item = await records.findOne({
        _id: new ObjectId(body.id),
        $or: [
          { owner },
          { volunteer: owner },
          {
            kind: "Donation",
            state: "Available",
            ...(role === "Volunteer" ? {} : { owner }),
          },
        ],
      });
      if (!item) return fail("Record unavailable", 404);
      await reports.updateOne(
        { reporter: owner, itemId: body.id, resolved: false },
        { $set: { reason: clean(body.reason), updatedAt: new Date() } },
        { upsert: true },
      );
      return Response.json({ ok: true });
    }
    if (body.action === "resolve") {
      if (role !== "Admin") return fail("Admin only", 403);
      if (typeof body.id !== "string" || !ObjectId.isValid(body.id))
        return fail("Unknown report");
      await reports.updateOne(
        { _id: new ObjectId(body.id), resolved: false },
        { $set: { resolved: true, resolvedBy: owner, resolvedAt: new Date() } },
      );
      return Response.json({ ok: true });
    }
    const issues =
      role === "Admin"
        ? await reports
            .find(
              { resolved: false },
              { projection: { reason: 1, itemId: 1, updatedAt: 1 } },
            )
            .sort({ updatedAt: -1 })
            .limit(60)
            .toArray()
        : [];
    const volunteers =
      role === "Admin"
        ? await people
            .find(
              { $or: [{ role: "VOLUNTEER" }, { khidmatRole: "Volunteer" }] },
              {
                projection: {
                  name: 1,
                  email: 1,
                  verifiedVolunteer: 1,
                  volunteerStatus: 1,
                },
              },
            )
            .limit(100)
            .toArray()
        : [];
    if (body.action === "role" && !role) {
      if (!["Donor", "Receiver", "Volunteer"].includes(body.role))
        return fail("Invalid role");
      const selected = await people.updateOne(
        {
          _id: user._id,
          khidmatRole: { $in: [null] },
          role: { $in: [null] },
        },
        {
          $set: {
            khidmatRole: body.role,
            role: body.role.toUpperCase(),
            onboardingCompleted: true,
            volunteerStatus: body.role === "Volunteer" ? "PENDING" : "NONE",
          },
        },
      );
      if (!selected.matchedCount) return fail("Role already selected.", 409);
      return Response.json({ ok: true });
    }
    if (!role) return Response.json({ role: null, rows: [] });
    const now = new Date();
    await records.updateMany(
      {
        kind: "Medical",
        attachmentUntil: { $lte: now },
        attachment: { $exists: true },
      },
      { $unset: { attachment: "", attachmentUntil: "" } },
    );
    if (body.action === "attachment") {
      if (typeof body.id !== "string" || !ObjectId.isValid(body.id))
        return fail("Request unavailable", 404);
      const medical = await records.findOne(
        {
          _id: new ObjectId(body.id),
          kind: "Medical",
          ...(role === "Admin" ? {} : { owner }),
        },
        { projection: { attachment: 1, attachmentUntil: 1 } },
      );
      if (!medical?.attachment || medical.attachmentUntil <= now)
        return fail("Document unavailable", 404);
      return Response.json(
        { image: medical.attachment },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const open = { kind: "Donation", state: "Available", end: { $gt: now } };
    if (body.action === "edit") {
      if (
        !["Donor", "Receiver"].includes(role) ||
        typeof body.id !== "string" ||
        !ObjectId.isValid(body.id)
      )
        return fail("Editing unavailable", 403);
      const count = Number(body.count),
        title = clean(body.title),
        end = new Date(body.end);
      if (
        !title ||
        !Number.isInteger(count) ||
        count < 1 ||
        count > 10000 ||
        !(end > now)
      )
        return fail("Check title, count and deadline.");
      const edited = await records.updateOne(
        {
          _id: new ObjectId(body.id),
          owner,
          state: { $in: ["Available", "Pending"] },
          end: { $gt: now },
          start: { $lt: end },
          kind: { $in: ["Donation", "Food"] },
        },
        {
          $set: { title, count, end, updatedAt: now },
          $push: { events: { state: "Edited", at: now } },
        } as import("mongodb").Document,
      );
      if (!edited.modifiedCount)
        return fail("Already matched, expired or invalid deadline.", 409);
      return Response.json({ ok: true });
    }
    if (body.action === "create") {
      const kind = body.kind;
      if (!(
        (role === "Donor" && kind === "Donation") ||
        (role === "Receiver" && ["Food", "Medical"].includes(kind))
      ))
        return fail("Access denied", 403);
      const title = clean(body.title),
        area = clean(body.area),
        address = clean(body.address),
        phone = clean(body.phone);
      const count = Number(body.count),
        start = new Date(body.start || now),
        end = new Date(body.end);
      const point = body.point;
      if (
        point !== undefined &&
        (!Array.isArray(point) ||
          point.length !== 2 ||
          !point.every(Number.isFinite) ||
          distance(point, centres[area] ?? [0, 0]) > 12)
      )
        return fail("Choose a point within 12 km of your area.");
      const category =
        clean(body.category) || (kind === "Donation" ? "Other" : needs[0]);
      const allergens = body.allergens ?? [];
      if (
        !Array.isArray(allergens) ||
        allergens.length > restrictions.length ||
        !allergens.every((v) => restrictions.includes(v)) ||
        !(kind === "Donation" ? foodTypes : needs).includes(category)
      )
        return fail("Check category and allergens");
      const specified = body.specified === "yes" || allergens.length > 0;
      const donorType = clean(body.donorType) || "Individual";
      const urgency = clean(body.urgency) || "Normal";
      if (
        ![
          "Individual",
          "Restaurant",
          "Bakery",
          "Wedding hall",
          "Shop",
          "Caterer",
          "Community kitchen",
        ].includes(donorType) ||
        !["Normal", "Urgent"].includes(urgency)
      )
        return fail("Invalid assistance details");
      const medicalType = clean(body.medicalType) || "General support";
      if (
        kind === "Medical" &&
        ![
          "General support",
          "Medication",
          "Hospital visit",
          "Cost assistance",
          "Equipment",
        ].includes(medicalType)
      )
        return fail("Choose a medical support type");
      const photo = body.photo || "";
      if (photo && kind !== "Donation" && kind !== "Medical")
        return fail("Only food donations accept photos");
      if (
        !title ||
        !Object.hasOwn(centres, area) ||
        !address ||
        !/^\+?[0-9 -]{7,18}$/.test(phone) ||
        !Number.isInteger(count) ||
        count < 1 ||
        count > 10000 ||
        !(end > now && end > start) ||
        (photo &&
          (typeof photo !== "string" ||
            !/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(photo) ||
            photo.length > 2800000))
      )
        return fail("Check details, phone, servings and deadline.");
      let savedPhoto = "";
      try {
        if (kind === "Medical" && photo) {
          if (
            typeof photo !== "string" ||
            !photo.startsWith("data:image/jpeg;base64,") ||
            Buffer.from(photo.slice(23), "base64")
              .subarray(0, 3)
              .toString("hex") !== "ffd8ff"
          )
            return fail("Invalid medical image");
          savedPhoto = photo;
        } else savedPhoto = await foodImage(photo);
      } catch {
        return fail(
          "Could not save photo. Check image or upload settings.",
          422,
        );
      }
      await records.insertOne({
        owner,
        kind,
        title,
        area,
        address,
        phone,
        count,
        start,
        end,
        ...(kind === "Medical"
          ? {}
          : { category, allergens: [...new Set(allergens)], specified }),
        ...(kind === "Donation"
          ? {
              donorType,
              notes: clean(body.notes),
              packaging: clean(body.packaging),
            }
          : { urgency }),
        ...(kind === "Medical" ? { medicalType } : {}),
        ...(point ? { point } : {}),
        ...(kind === "Medical" && savedPhoto
          ? {
              attachment: savedPhoto,
              attachmentUntil: new Date(now.getTime() + 7 * 86400000),
            }
          : { photo: savedPhoto }),
        events: [
          { state: kind === "Donation" ? "Available" : "Pending", at: now },
        ],
        createdAt: now,
        updatedAt: now,
        state: kind === "Donation" ? "Available" : "Pending",
      });
    } else if (body.action) {
      if (typeof body.id !== "string" || !ObjectId.isValid(body.id))
        return fail("Invalid ID");
      const _id = new ObjectId(body.id);
      const changes: Record<string, string[]> = {
        claim: ["Volunteer", "Available", "Claimed"],
        pickup: ["Volunteer", "Claimed", "Picked up"],
        drive: ["Volunteer", "Picked up", "In transit"],
        deliver: ["Volunteer", "In transit", "Delivered"],
        confirm: ["Receiver", "Delivered", "Confirmed"],
        approve: ["Admin", "Pending", "Approved"],
        reject: ["Admin", "Pending", "Rejected"],
        complete: ["Admin", "Approved", "Completed"],
      };
      const filter: Record<string, unknown> = { _id };
      const patch: Record<string, unknown> = { updatedAt: now };
      if (body.action === "release") {
        if (role !== "Volunteer") return fail("Volunteer only", 403);
        const current = await records.findOne({
          _id,
          volunteer: owner,
          state: "Claimed",
        });
        if (!current?.requestId) return fail("Pickup unavailable", 409);
        const session = db.client.startSession();
        try {
          await session.withTransaction(async () => {
            const freed = await records.updateOne(
              {
                _id,
                volunteer: owner,
                state: "Claimed",
                requestId: current.requestId,
              },
              {
                $unset: {
                  volunteer: "",
                  recipient: "",
                  requestId: "",
                  method: "",
                  servings: "",
                  km: "",
                  usedPins: "",
                },
                $set: { state: "Available", updatedAt: now },
                $push: { events: { state: "Released", at: now } },
              } as import("mongodb").Document,
              { session },
            );
            const request = await records.updateOne(
              { _id: new ObjectId(current.requestId), state: "Matched" },
              {
                $set: { state: "Pending", updatedAt: now },
                $push: { events: { state: "Pending", at: now } },
              } as import("mongodb").Document,
              { session },
            );
            if (!freed.modifiedCount || !request.modifiedCount)
              throw Error("Conflict");
          });
          return Response.json({ ok: true });
        } catch {
          return fail("Pickup changed. Refresh.", 409);
        } finally {
          await session.endSession();
        }
      }
      if (body.action === "cancel") {
        if (await records.findOne({ requestId: body.id }))
          return fail("Already assigned", 409);
        Object.assign(filter, {
          owner,
          state: { $in: ["Available", "Pending"] },
        });
        patch.state = "Cancelled";
      } else {
        if (
          !Object.hasOwn(
            changes,
            body.action === "preview" ? "claim" : body.action,
          )
        )
          return fail("Unknown action");
        const change =
          changes[body.action === "preview" ? "claim" : body.action];
        if (!change || change[0] !== role) return fail("Access denied", 403);
        filter.state = change[1];
        patch.state = change[2];
        if (body.action === "claim" && typeof body.id !== "string")
          return fail("Invalid assignment");
        if (body.action === "pickup") {
          filter.start = { $lte: now };
          filter.end = { $gt: now };
        }
        if (
          body.action === "claim" &&
          (await records.findOne({
            volunteer: owner,
            state: { $in: ["Claimed", "Picked up", "In transit"] },
          }))
        )
          return fail("Finish this delivery before claiming another.", 409);
        if (body.action === "claim" || body.action === "preview") {
          Object.assign(filter, open);
          const donation = await records.findOne(filter);
          if (!donation) return fail("Already claimed", 409);
          const taken = await records.distinct("requestId", {
            requestId: { $exists: true },
          });
          const candidates = await records
            .find(
              {
                kind: "Food",
                state: "Pending",
                area: { $in: Object.keys(centres) },
                count: { $lte: donation.count },
                end: { $gt: donation.start > now ? donation.start : now },
                _id: { $nin: taken.map((id) => new ObjectId(id)) },
              },
              {
                projection: {
                  category: 1,
                  allergens: 1,
                  urgency: 1,
                  updatedAt: 1,
                  count: 1,
                  end: 1,
                  area: 1,
                  owner: 1,
                  point: 1,
                },
              },
            )
            .sort({ createdAt: 1 })
            .limit(300)
            .toArray();
          if (!candidates.length) return fail("No suitable match yet", 409);
          const nearby = candidates
            .filter((r) =>
              compatible(
                donation as { category?: string },
                r as { category?: string },
              ),
            )
            .map((r) => ({
              ...r,
              owner: String(r.owner),
              point: r.point,
              urgency: r.urgency,
              count: Number(r.count),
              end: new Date(r.end),
              revision: r.updatedAt,
              km: distance(
                donation.point ?? centres[donation.area],
                r.point ?? centres[r.area],
              ),
            }))
            .filter((r) => r.km <= 8)
            .sort(
              (a, b) =>
                Number(b.urgency === "Urgent") -
                  Number(a.urgency === "Urgent") || a.km - b.km,
            )
            .slice(0, 12);
          if (!nearby.length)
            return fail(
              "No suitable request within 8 km of this area centre.",
              409,
            );
          const choiceKey = (
            candidate: (typeof nearby)[number],
            bucket = Math.floor(now.getTime() / 300000),
          ) =>
            createHash("sha256")
              .update(
                [
                  owner,
                  donation._id,
                  donation.updatedAt?.getTime(),
                  candidate._id,
                  candidate.revision?.getTime(),
                  bucket,
                ].join(":"),
              )
              .digest("hex");
          const selected =
            body.action === "claim" && body.choice
              ? nearby.findIndex(
                  (candidate) =>
                    choiceKey(candidate) === body.choice ||
                    choiceKey(
                      candidate,
                      Math.floor(now.getTime() / 300000) - 1,
                    ) === body.choice,
                )
              : -1;
          if (body.choice && selected < 0)
            return fail("This suggestion changed. Preview again.", 409);
          const match =
            selected >= 0
              ? { index: selected, method: "Volunteer confirmed" }
              : await matchFood(donation, nearby);
          const family = nearby[match.index];
          if (!family) return fail("No compatible request", 409);
          if (body.action === "preview")
            return Response.json(
              {
                suggestion: {
                  choice: choiceKey(family),
                  km: Math.round(family.km),
                  method: match.method,
                  servings: family.count,
                  available: donation.count,
                  until: family.end,
                  urgent: family.urgency === "Urgent",
                  precise: !!(donation.point && family.point),
                },
              },
              { headers: { "Cache-Control": "private, no-store" } },
            );
          filter.updatedAt = donation.updatedAt;
          patch.km = Math.round(family.km);
          patch.usedPins = !!(family.point && donation.point);
          patch.method = match.method;
          patch.servings = family.count;
          patch.urgent = family.urgency === "Urgent";

          patch.recipient = family.owner;
          patch.requestId = String(family._id);
          patch.requestRevision = family.revision;
          patch.volunteer = owner;
        } else if (role === "Volunteer") filter.volunteer = owner;
        else if (role === "Receiver") filter.owner = owner;
        else filter.kind = "Medical";
      }
      if (body.action === "confirm") {
        if (!(await records.findOne({ _id, owner, kind: "Food" })))
          return fail("Unknown request", 404);
        delete filter._id;
        delete filter.owner;
        filter.requestId = body.id;
      }
      if (patch.requestId || body.action === "cancel") {
        const session = db.client.startSession();
        try {
          await session.withTransaction(async () => {
            if (patch.requestId) {
              const reserved = await records.updateOne(
                {
                  _id: new ObjectId(String(patch.requestId)),
                  state: "Pending",
                  updatedAt: patch.requestRevision,
                  end: { $gt: new Date() },
                },
                {
                  $set: { state: "Matched", updatedAt: now },
                  $push: { events: { state: "Matched", at: now } },
                } as import("mongodb").Document,
                { session },
              );
              if (!reserved.modifiedCount) throw Error("Unavailable");
              filter.end = { $gt: new Date() };
            }
            const changed = await records.updateOne(
              filter,
              {
                $set: patch,
                $push: { events: { state: patch.state, at: now } },
              } as import("mongodb").Document,
              { session },
            );
            if (!changed.modifiedCount) throw Error("Unavailable");
          });
        } catch {
          return fail("Assignment unavailable. Refresh and retry.", 409);
        } finally {
          await session.endSession();
        }
      } else {
        const result = await records.updateOne(filter, {
          $set: patch,
          $push: { events: { state: patch.state, at: now } },
        } as import("mongodb").Document);
        if (!result.modifiedCount)
          return fail("Already updated or unavailable", 409);
      }
    }
    const query =
      role === "Admin"
        ? {}
        : role === "Volunteer"
          ? { $or: [open, { volunteer: owner }] }
          : { owner };
    const entries = await records
      .find(query)
      .sort({ createdAt: -1 })
      .limit(80)
      .toArray();
    const ids = entries.map((e) => String(e._id));
    const related = await records
      .find({
        $or: [
          { requestId: { $in: ids } },
          {
            _id: {
              $in: entries
                .filter((e) => e.requestId)
                .map((e) => new ObjectId(e.requestId)),
            },
          },
        ],
      })
      .toArray();
    const inboxState = await inbox.findOne({ _id: user._id });
    const notices = await records
      .find(
        {
          $or: [
            { owner },
            { volunteer: owner },
            { recipient: owner },
            ...(role === "Admin" ? [{ kind: "Medical" }] : []),
          ],
          "events.0": { $exists: true },
        },
        { projection: { events: 1, kind: 1, requestId: 1, recipient: 1 } },
      )
      .sort({ updatedAt: -1 })
      .limit(100)
      .toArray();
    const history = notices
      .flatMap((e) =>
        e.events
          .filter(
            (event: { at: Date }) =>
              event.at > (inboxState?.clearedAt ?? new Date(0)),
          )
          .map((event: { at: Date; state: string }) => ({
            at: event.at,
            state: event.state,
            kind: e.recipient === owner ? "Food" : e.kind,
            unread: event.at > (inboxState?.readAt ?? new Date(0)),
          })),
      )
      .sort((a, b) => +b.at - +a.at)
      .slice(0, 50);
    const analytics =
      role === "Admin"
        ? await records
            .aggregate([
              {
                $facet: {
                  services: [{ $group: { _id: "$kind", total: { $sum: 1 } } }],
                  deliveries: [
                    { $match: { kind: "Donation", state: "Confirmed" } },
                    {
                      $group: {
                        _id: {
                          $dateToString: {
                            date: "$updatedAt",
                            format: "%Y-%m",
                            timezone: "Asia/Karachi",
                          },
                        },
                        meals: { $sum: "$servings" },
                        trips: { $sum: 1 },
                      },
                    },
                    { $sort: { _id: -1 } },
                    { $limit: 6 },
                  ],
                },
              },
            ])
            .toArray()
        : [];
    const personal = role === "Volunteer" ? { volunteer: owner } : { owner };
    const [totals] = await records
      .aggregate([
        { $match: role === "Admin" ? {} : personal },
        {
          $group: {
            _id: null,
            records: { $sum: 1 },
            trips: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$kind", "Donation"] },
                      { $eq: ["$state", "Confirmed"] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            portions: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ["$kind", "Donation"] },
                      { $eq: ["$state", "Confirmed"] },
                    ],
                  },
                  "$servings",
                  0,
                ],
              },
            },
          },
        },
      ])
      .toArray();
    const rows = entries.map((e) => {
      const active =
        role === "Volunteer" &&
        e.volunteer === owner &&
        ["Claimed", "Picked up", "In transit"].includes(e.state);
      const family = related.find((r) => String(r._id) === e.requestId);
      const linked = related.find((r) => r.requestId === String(e._id));
      return {
        timeline: [
          ...(e.events ?? []),
          ...(linked?.events ?? []).filter(
            (ev: { at: Date }) => ev.at >= e.updatedAt,
          ),
        ].map((ev: { state: string; at: Date }) => ({
          state: ev.state,
          at: ev.at,
        })),
        donorType: e.donorType,
        packaging: e.packaging,
        notes: active || e.owner === owner ? e.notes : undefined,
        urgency: e.urgency,
        urgent: e.urgent,
        km: e.km,
        precise: !!e.usedPins,
        updatedAt: linked?.updatedAt ?? e.updatedAt ?? e.createdAt,
        category: e.category,
        allergens: e.allergens,
        specified: e.specified,
        method: e.method,
        destination:
          active && family ? family.address + " · " + family.phone : undefined,
        id: String(e._id),
        medicalType: e.medicalType,
        kind: e.kind,
        title:
          role === "Volunteer" && !active
            ? "Food pickup in " + e.area
            : e.title,
        count: e.servings ?? e.count,
        area: e.area,
        hasAttachment:
          e.kind === "Medical" && !!e.attachment && e.attachmentUntil > now,
        photo: e.kind === "Donation" ? e.photo : undefined,
        start: e.start,
        end: e.end,
        state:
          linked?.state ??
          (["Available", "Pending"].includes(e.state) && e.end <= now
            ? "Expired"
            : e.state),
        contact:
          e.owner === owner ||
          active ||
          (role === "Admin" && e.kind === "Medical")
            ? e.address + " · " + e.phone
            : undefined,
      };
    });
    return Response.json(
      {
        role,
        totals,
        rows,
        volunteers: volunteers.map((v) => ({
          ...v,
          verifiedVolunteer:
            v.volunteerStatus === "VERIFIED" ||
            (!v.volunteerStatus && v.verifiedVolunteer === true),
        })),
        accounts,
        history,
        issues,
        analytics: analytics[0],
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return fail("Could not access Khidmat. Try again.", 503);
  }
}
export { handle as GET, handle as POST };
