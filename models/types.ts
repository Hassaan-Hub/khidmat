import type { ObjectId } from "mongodb";

/* ------------------------------------------------------------------ */
/* Shared unions                                                       */
/* ------------------------------------------------------------------ */

export type Role = "DONOR" | "VOLUNTEER" | "RECEIVER" | "ADMIN";
export type PublicRole = Exclude<Role, "ADMIN">;
export type AuthProvider = "manual" | "google";
export type VolunteerStatus = "NONE" | "PENDING" | "VERIFIED" | "REJECTED";

export type GeoPoint = { type: "Point"; coordinates: [number, number] };

/* ------------------------------------------------------------------ */
/* Users                                                               */
/* ------------------------------------------------------------------ */

export type VolunteerProfile = {
  transport?: "WALKING" | "BICYCLE" | "MOTORCYCLE" | "CAR" | "VAN";
  availability?: string;
  serviceArea?: string;
};

export type UserDoc = {
  _id: ObjectId;
  name: string;
  email: string;
  passwordHash?: string;
  firebaseUid?: string;
  authProvider: AuthProvider;
  role?: Role;
  phone?: string;
  avatar?: string;
  city?: string;
  area?: string;
  onboardingCompleted: boolean;
  isVerified: boolean;
  isSuspended: boolean;
  volunteerStatus: VolunteerStatus;
  volunteerProfile?: VolunteerProfile;
  resetDigest?: string;
  resetUntil?: Date;
  /* legacy fields kept for backwards compatibility with existing records */
  khidmatRole?: string;
  verifiedVolunteer?: boolean;
  createdAt: Date;
  updatedAt: Date;
};

/* ------------------------------------------------------------------ */
/* Donations                                                           */
/* ------------------------------------------------------------------ */

export const DONATION_STATUSES = [
  "AVAILABLE",
  "MATCHED",
  "CLAIMED",
  "PICKED_UP",
  "IN_TRANSIT",
  "DELIVERED",
  "CANCELLED",
  "EXPIRED",
] as const;
export type DonationStatus = (typeof DONATION_STATUSES)[number];

export type DonationDoc = {
  _id: ObjectId;
  donorId: ObjectId;
  title: string;
  description: string;
  category: string;
  images: string[];
  quantity: number;
  unit: string;
  servings: number;
  preparationTime?: Date;
  pickupStart: Date;
  pickupDeadline: Date;
  availableUntil: Date;
  pickupLocation?: GeoPoint;
  pickupAddress: string;
  area: string;
  contactNumber: string;
  packaging?: string;
  allergens: string[];
  allergensSpecified: boolean;
  dietaryInformation?: string;
  specialInstructions?: string;
  status: DonationStatus;
  volunteerId?: ObjectId;
  matchedRequestId?: ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

/* ------------------------------------------------------------------ */
/* Assistance requests                                                 */
/* ------------------------------------------------------------------ */

export const REQUEST_STATUSES = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "MATCHED",
  "ASSIGNED",
  "IN_TRANSIT",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export type RequestType = "FOOD" | "MEDICAL";
export type Urgency = "NORMAL" | "URGENT";

export type PrivateDocument = {
  name: string;
  mime: string;
  dataUrl: string;
  uploadedAt: Date;
  expiresAt: Date;
};

export type RequestDoc = {
  _id: ObjectId;
  receiverId: ObjectId;
  requestType: RequestType;
  familyMembers?: number;
  requiredServings?: number;
  preferences?: string;
  dietaryRestrictions: string[];
  requiredDate?: Date;
  medicalCategory?: string;
  requiredAssistance?: string;
  privateDescription?: string;
  privateDocuments: PrivateDocument[];
  privateLocation?: GeoPoint;
  privateAddress: string;
  contactNumber: string;
  area: string;
  urgency: Urgency;
  status: RequestStatus;
  matchedDonationId?: ObjectId;
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
};

/* ------------------------------------------------------------------ */
/* Deliveries                                                          */
/* ------------------------------------------------------------------ */

export const DELIVERY_STATUSES = [
  "CLAIMED",
  "PICKED_UP",
  "IN_TRANSIT",
  "DELIVERED",
  "CONFIRMED",
  "CANCELLED",
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export const ACTIVE_DELIVERY_STATUSES: DeliveryStatus[] = [
  "CLAIMED",
  "PICKED_UP",
  "IN_TRANSIT",
];

export type DeliveryEvent = {
  status: DeliveryStatus | "REPORTED";
  at: Date;
  by?: ObjectId;
  note?: string;
};

export type DeliveryDoc = {
  _id: ObjectId;
  donationId: ObjectId;
  requestId: ObjectId;
  volunteerId: ObjectId;
  donorId: ObjectId;
  receiverId: ObjectId;
  status: DeliveryStatus;
  claimedAt: Date;
  pickedUpAt?: Date;
  deliveryStartedAt?: Date;
  deliveredAt?: Date;
  confirmedAt?: Date;
  cancelledAt?: Date;
  cancelReason?: string;
  statusHistory: DeliveryEvent[];
  createdAt: Date;
  updatedAt: Date;
};

/* ------------------------------------------------------------------ */
/* Matches                                                             */
/* ------------------------------------------------------------------ */

export type MatchCandidate = {
  candidateId: string;
  requestId: ObjectId;
  distanceKm: number;
  requiredServings: number;
  urgency: Urgency;
  area: string;
  waitingMinutes: number;
  reasons: string[];
};

export type MatchDoc = {
  _id: ObjectId;
  donationId: ObjectId;
  requestId: ObjectId;
  matchingMethod: "GEMINI" | "FALLBACK" | "MANUAL";
  distanceKm: number;
  matchingReasons: string[];
  explanation: string;
  candidates: { candidateId: string; requestId: ObjectId }[];
  status: "RECOMMENDED" | "CONFIRMED" | "DISMISSED" | "SUPERSEDED";
  approvedBy?: ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

/* ------------------------------------------------------------------ */
/* Notifications                                                       */
/* ------------------------------------------------------------------ */

export const NOTIFICATION_TYPES = [
  "DONATION_CREATED",
  "DONATION_MATCHED",
  "PICKUP_CLAIMED",
  "VOLUNTEER_ASSIGNED",
  "REQUEST_APPROVED",
  "REQUEST_REJECTED",
  "FOOD_COLLECTED",
  "DELIVERY_STARTED",
  "DELIVERY_COMPLETED",
  "DONATION_EXPIRING",
  "VOLUNTEER_VERIFIED",
  "MEDICAL_REQUEST_UPDATED",
  "ADMIN_MESSAGE",
  "DELIVERY_CONFIRMED",
  "ASSIGNMENT_CANCELLED",
  "REQUEST_SUBMITTED",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export type NotificationDoc = {
  _id: ObjectId;
  userId: ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  relatedRecordId?: string;
  isRead: boolean;
  createdAt: Date;
};

/* ------------------------------------------------------------------ */
/* Reports & audit                                                     */
/* ------------------------------------------------------------------ */

export type ReportDoc = {
  _id: ObjectId;
  reportedBy: ObjectId;
  relatedRecordId: ObjectId;
  relatedType: "DONATION" | "DELIVERY" | "REQUEST";
  category: string;
  description: string;
  status: "OPEN" | "RESOLVED";
  createdAt: Date;
  resolvedBy?: ObjectId;
  resolvedAt?: Date;
  resolutionNote?: string;
};

export type AuditLogDoc = {
  _id: ObjectId;
  actorId: ObjectId;
  action: string;
  targetType: "USER" | "DONATION" | "REQUEST" | "DELIVERY" | "REPORT" | "MATCH";
  targetId: string;
  reason?: string;
  createdAt: Date;
};

export type SessionDoc = {
  _id: string;
  userId: ObjectId;
  credential: string;
  expiresAt: Date;
  createdAt: Date;
};
