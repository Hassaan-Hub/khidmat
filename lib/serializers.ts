import type {
  DeliveryDoc,
  DonationDoc,
  RequestDoc,
  Role,
  UserDoc,
} from "../models/types";
import type {
  DeliveryDTO,
  DeliverySummary,
  DonationDetail,
  PublicDonation,
  RequestDTO,
} from "../models/dto";
import { iso, isoOrNull } from "./http";

type Viewer = { userId?: string; role: Role | null };

export function publicDonation(
  donation: DonationDoc,
  extras: { donorName?: string; distanceKm?: number } = {},
): PublicDonation {
  return {
    id: donation._id.toHexString(),
    title: donation.title,
    description: donation.description,
    category: donation.category,
    images: donation.images ?? [],
    quantity: donation.quantity,
    unit: donation.unit,
    servings: donation.servings,
    area: donation.area,
    pickupStart: iso(donation.pickupStart),
    pickupDeadline: iso(donation.pickupDeadline),
    availableUntil: iso(donation.availableUntil),
    status: donation.status,
    createdAt: iso(donation.createdAt),
    allergens: donation.allergens ?? [],
    allergensSpecified: !!donation.allergensSpecified,
    packaging: donation.packaging,
    dietaryInformation: donation.dietaryInformation,
    donorName: extras.donorName,
    distanceKm: extras.distanceKm,
  };
}

export function deliverySummary(
  delivery: DeliveryDoc,
  volunteerName?: string | null,
): DeliverySummary {
  return {
    id: delivery._id.toHexString(),
    status: delivery.status,
    claimedAt: iso(delivery.claimedAt),
    pickedUpAt: isoOrNull(delivery.pickedUpAt),
    deliveryStartedAt: isoOrNull(delivery.deliveryStartedAt),
    deliveredAt: isoOrNull(delivery.deliveredAt),
    confirmedAt: isoOrNull(delivery.confirmedAt),
    volunteerName: volunteerName ?? null,
  };
}

export function donationDetail(
  donation: DonationDoc,
  viewer: Viewer,
  extras: {
    donor?: Pick<UserDoc, "name" | "email"> | null;
    volunteer?: Pick<UserDoc, "name" | "phone"> | null;
    delivery?: DeliveryDoc | null;
    matchedRequest?: Pick<RequestDoc, "area" | "requiredServings" | "urgency"> | null;
    now?: Date;
  } = {},
): DonationDetail {
  const now = extras.now ?? new Date();
  const isAdmin = viewer.role === "ADMIN";
  const isOwner = !!viewer.userId && viewer.userId === donation.donorId.toHexString();
  const isAssignedVolunteer =
    !!viewer.userId && donation.volunteerId?.toHexString() === viewer.userId;
  const canSeePrivate = isAdmin || isOwner || isAssignedVolunteer;
  const open = donation.status === "AVAILABLE" || donation.status === "MATCHED";
  const notExpired = new Date(donation.availableUntil).getTime() > now.getTime();

  return {
    ...publicDonation(donation, { donorName: extras.donor?.name }),
    pickupAddress: canSeePrivate ? donation.pickupAddress : undefined,
    contactNumber: canSeePrivate ? donation.contactNumber : undefined,
    pickupLocation: canSeePrivate && donation.pickupLocation
      ? {
          lat: donation.pickupLocation.coordinates[1],
          lng: donation.pickupLocation.coordinates[0],
        }
      : null,
    specialInstructions: canSeePrivate ? donation.specialInstructions : undefined,
    matchedRequestId: donation.matchedRequestId?.toHexString() ?? null,
    donor: extras.donor
      ? { id: donation.donorId.toHexString(), name: extras.donor.name, email: isAdmin ? extras.donor.email : undefined }
      : null,
    volunteer: extras.volunteer
      ? { id: donation.volunteerId?.toHexString() ?? "", name: extras.volunteer.name, phone: extras.volunteer.phone }
      : null,
    delivery: extras.delivery ? deliverySummary(extras.delivery, extras.volunteer?.name) : null,
    match:
      (isAdmin || isOwner) && extras.matchedRequest
        ? {
            area: extras.matchedRequest.area,
            requiredServings: extras.matchedRequest.requiredServings ?? 1,
            urgency: extras.matchedRequest.urgency,
          }
        : null,
    permissions: {
      canEdit: (isOwner || isAdmin) && donation.status === "AVAILABLE" && notExpired,
      canCancel: (isOwner || isAdmin) && open && notExpired,
      canDelete:
        (isOwner || isAdmin) &&
        ["AVAILABLE", "EXPIRED", "CANCELLED"].includes(donation.status),
      canClaim: viewer.role === "VOLUNTEER" && open && notExpired,
      canMatch: (isOwner || isAdmin || viewer.role === "VOLUNTEER") && donation.status === "AVAILABLE" && notExpired,
    },
  };
}

export function requestDTO(
  request: RequestDoc,
  viewer: Viewer,
  extras: {
    receiver?: Pick<UserDoc, "name" | "email" | "phone"> | null;
    donation?: Pick<DonationDoc, "_id" | "title" | "area" | "servings" | "images" | "status"> | null;
    delivery?: DeliveryDoc | null;
    volunteerName?: string | null;
    /** True when the viewer is the volunteer currently assigned to this request. */
    assignedVolunteer?: boolean;
    now?: Date;
  } = {},
): RequestDTO {
  const now = extras.now ?? new Date();
  const isAdmin = viewer.role === "ADMIN";
  const isOwner = !!viewer.userId && viewer.userId === request.receiverId.toHexString();
  const operational = isAdmin || isOwner || !!extras.assignedVolunteer;
  const canSeeDocuments = isAdmin || isOwner;
  const pendingReview = request.status === "SUBMITTED" || request.status === "UNDER_REVIEW";
  const editableStatus =
    request.requestType === "FOOD"
      ? request.status === "APPROVED" && !request.matchedDonationId
      : pendingReview;
  const documents = request.privateDocuments ?? [];
  const activeDocuments = documents.filter(
    (document) => new Date(document.expiresAt).getTime() > now.getTime(),
  );

  return {
    id: request._id.toHexString(),
    requestType: request.requestType,
    status: request.status,
    familyMembers: operational ? request.familyMembers : undefined,
    requiredServings: operational || isAdmin ? request.requiredServings : undefined,
    preferences: operational ? request.preferences : undefined,
    dietaryRestrictions: request.dietaryRestrictions ?? [],
    requiredDate: isoOrNull(request.requiredDate),
    medicalCategory: isAdmin || isOwner ? request.medicalCategory : undefined,
    requiredAssistance: operational ? request.requiredAssistance : undefined,
    privateDescription: operational ? request.privateDescription : undefined,
    privateAddress: operational ? request.privateAddress : undefined,
    contactNumber: operational ? request.contactNumber : undefined,
    area: request.area,
    urgency: request.urgency ?? "NORMAL",
    matchedDonationId: request.matchedDonationId?.toHexString() ?? null,
    rejectionReason: isOwner || isAdmin ? request.rejectionReason : undefined,
    createdAt: iso(request.createdAt),
    updatedAt: iso(request.updatedAt),
    documents: canSeeDocuments
      ? activeDocuments.map((document) => ({
          name: document.name,
          uploadedAt: iso(document.uploadedAt),
        }))
      : [],
    hasDocuments: canSeeDocuments && activeDocuments.length > 0,
    receiver:
      (isAdmin || !!extras.assignedVolunteer) && extras.receiver
        ? {
            id: request.receiverId.toHexString(),
            name: extras.receiver.name,
            email: isAdmin ? extras.receiver.email : undefined,
            phone: extras.receiver.phone,
          }
        : null,
    donation: extras.donation
      ? {
          id: extras.donation._id.toHexString(),
          title: extras.donation.title,
          area: extras.donation.area,
          servings: extras.donation.servings,
          images: extras.donation.images ?? [],
          status: extras.donation.status,
        }
      : null,
    delivery: extras.delivery
      ? deliverySummary(extras.delivery, extras.volunteerName)
      : null,
    permissions: {
      canEdit: isOwner && editableStatus,
      canCancel: isOwner && (pendingReview || request.status === "APPROVED" || request.status === "MATCHED"),
      canConfirm: isOwner && extras.delivery?.status === "DELIVERED",
      canReview: isAdmin && request.requestType === "MEDICAL" && pendingReview,
      canMatch: isAdmin && request.requestType === "FOOD" && request.status === "APPROVED" && !request.matchedDonationId,
    },
  };
}

export function deliveryDTO(
  delivery: DeliveryDoc,
  viewer: Viewer,
  extras: {
    donation: DonationDoc;
    request: RequestDoc;
    volunteer?: Pick<UserDoc, "name" | "phone" | "volunteerProfile"> | null;
    donor?: Pick<UserDoc, "name" | "phone"> | null;
    receiver?: Pick<UserDoc, "name" | "phone"> | null;
    reported?: boolean;
    now?: Date;
  },
): DeliveryDTO {
  const now = extras.now ?? new Date();
  const userId = viewer.userId;
  const isAdmin = viewer.role === "ADMIN";
  const isVolunteer = !!userId && delivery.volunteerId.toHexString() === userId;
  const isReceiver = !!userId && delivery.receiverId.toHexString() === userId;
  const isDonor = !!userId && delivery.donorId.toHexString() === userId;
  const viewerRole: Role = isAdmin ? "ADMIN" : isVolunteer ? "VOLUNTEER" : isReceiver ? "RECEIVER" : "DONOR";
  const canSeePickup = isAdmin || isVolunteer;
  const canSeeDrop = isAdmin || isVolunteer;

  return {
    id: delivery._id.toHexString(),
    status: delivery.status,
    donationId: delivery.donationId.toHexString(),
    requestId: delivery.requestId.toHexString(),
    claimedAt: iso(delivery.claimedAt),
    pickedUpAt: isoOrNull(delivery.pickedUpAt),
    deliveryStartedAt: isoOrNull(delivery.deliveryStartedAt),
    deliveredAt: isoOrNull(delivery.deliveredAt),
    confirmedAt: isoOrNull(delivery.confirmedAt),
    cancelledAt: isoOrNull(delivery.cancelledAt),
    statusHistory: (delivery.statusHistory ?? []).map((event) => ({
      status: event.status,
      at: iso(event.at),
      note: event.note,
    })),
    donation: {
      id: extras.donation._id.toHexString(),
      title: extras.donation.title,
      images: extras.donation.images ?? [],
      category: extras.donation.category,
      servings: extras.donation.servings,
      unit: extras.donation.unit,
      area: extras.donation.area,
      pickupAddress: canSeePickup ? extras.donation.pickupAddress : null,
      contactNumber: canSeePickup ? extras.donation.contactNumber : null,
      pickupStart: iso(extras.donation.pickupStart),
      pickupDeadline: iso(extras.donation.pickupDeadline),
      availableUntil: iso(extras.donation.availableUntil),
      donorName: isAdmin || isVolunteer || isDonor ? extras.donor?.name ?? null : null,
      donorPhone: isAdmin || isVolunteer ? extras.donor?.phone ?? null : null,
    },
    request: {
      id: extras.request._id.toHexString(),
      area: extras.request.area,
      privateAddress: canSeeDrop ? extras.request.privateAddress : null,
      contactNumber: canSeeDrop ? extras.request.contactNumber : null,
      familyMembers: isAdmin || isVolunteer || isReceiver ? extras.request.familyMembers ?? null : null,
      requiredServings: extras.request.requiredServings ?? null,
      urgency: extras.request.urgency ?? "NORMAL",
      preferences: isAdmin || isVolunteer || isReceiver ? extras.request.preferences ?? null : null,
      dietaryRestrictions: isAdmin || isVolunteer || isReceiver ? extras.request.dietaryRestrictions ?? [] : [],
      privateDescription: canSeeDrop ? extras.request.privateDescription ?? null : null,
      receiverName: isAdmin || isVolunteer || isReceiver ? extras.receiver?.name ?? null : null,
      receiverPhone: isAdmin || isVolunteer || isReceiver ? extras.receiver?.phone ?? null : null,
    },
    volunteer:
      isAdmin || isVolunteer || isReceiver || isDonor
        ? {
            id: delivery.volunteerId.toHexString(),
            name: extras.volunteer?.name ?? "Volunteer",
            phone: extras.volunteer?.phone ?? null,
            transport: extras.volunteer?.volunteerProfile?.transport ?? null,
          }
        : null,
    viewer: viewerRole,
    canAdvance: isVolunteer && ["CLAIMED", "PICKED_UP", "IN_TRANSIT"].includes(delivery.status),
    canConfirm: isReceiver && delivery.status === "DELIVERED",
    canCancel:
      (isVolunteer && delivery.status === "CLAIMED") ||
      (isAdmin && delivery.status === "CLAIMED"),
    canReport: (isVolunteer || isReceiver || isDonor) && delivery.status !== "CANCELLED",
    reported: !!extras.reported,
  };
}

export function isViewerAllowedForDelivery(
  delivery: Pick<DeliveryDoc, "volunteerId" | "donorId" | "receiverId">,
  viewer: Viewer,
): boolean {
  if (viewer.role === "ADMIN") return true;
  if (!viewer.userId) return false;
  return (
    delivery.volunteerId.toHexString() === viewer.userId ||
    delivery.donorId.toHexString() === viewer.userId ||
    delivery.receiverId.toHexString() === viewer.userId
  );
}
