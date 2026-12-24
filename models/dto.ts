import type {
  DeliveryStatus,
  DonationStatus,
  NotificationType,
  RequestStatus,
  RequestType,
  Role,
  Urgency,
  VolunteerStatus,
} from "./types";

export type UserDTO = {
  id: string;
  name: string;
  email: string;
  role: Role | null;
  authProvider: "manual" | "google";
  phone?: string;
  avatar?: string;
  city?: string;
  area?: string;
  onboardingCompleted: boolean;
  isVerified: boolean;
  isSuspended: boolean;
  volunteerStatus: VolunteerStatus;
  volunteerProfile?: {
    transport?: string;
    availability?: string;
    serviceArea?: string;
  };
  createdAt: string;
};

export type PublicDonation = {
  id: string;
  title: string;
  description: string;
  category: string;
  images: string[];
  quantity: number;
  unit: string;
  servings: number;
  area: string;
  pickupStart: string;
  pickupDeadline: string;
  availableUntil: string;
  status: DonationStatus;
  createdAt: string;
  allergens: string[];
  allergensSpecified: boolean;
  packaging?: string;
  dietaryInformation?: string;
  donorName?: string;
  distanceKm?: number;
};

export type DeliverySummary = {
  id: string;
  status: DeliveryStatus;
  claimedAt: string;
  pickedUpAt?: string | null;
  deliveryStartedAt?: string | null;
  deliveredAt?: string | null;
  confirmedAt?: string | null;
  volunteerName?: string | null;
};

export type DonationDetail = PublicDonation & {
  pickupAddress?: string;
  contactNumber?: string;
  pickupLocation?: { lat: number; lng: number } | null;
  specialInstructions?: string;
  matchedRequestId?: string | null;
  donor?: { id: string; name: string; email?: string } | null;
  volunteer?: { id: string; name: string; phone?: string | null } | null;
  delivery?: DeliverySummary | null;
  permissions: {
    canEdit: boolean;
    canCancel: boolean;
    canDelete: boolean;
    canClaim: boolean;
    canMatch: boolean;
  };
  match?: {
    area: string;
    requiredServings: number;
    urgency: Urgency;
  } | null;
};

export type RequestDTO = {
  id: string;
  requestType: RequestType;
  status: RequestStatus;
  familyMembers?: number;
  requiredServings?: number;
  preferences?: string;
  dietaryRestrictions: string[];
  requiredDate?: string | null;
  medicalCategory?: string;
  requiredAssistance?: string;
  privateDescription?: string;
  privateAddress?: string;
  contactNumber?: string;
  area: string;
  urgency: Urgency;
  matchedDonationId?: string | null;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
  documents: { name: string; uploadedAt: string }[];
  hasDocuments: boolean;
  receiver?: { id: string; name: string; email?: string; phone?: string } | null;
  donation?: {
    id: string;
    title: string;
    area: string;
    servings: number;
    images: string[];
    status: DonationStatus;
  } | null;
  delivery?: DeliverySummary | null;
  permissions: {
    canEdit: boolean;
    canCancel: boolean;
    canConfirm: boolean;
    canReview: boolean;
    canMatch: boolean;
  };
};

export type DeliveryDTO = {
  id: string;
  status: DeliveryStatus;
  donationId: string;
  requestId: string;
  claimedAt: string;
  pickedUpAt?: string | null;
  deliveryStartedAt?: string | null;
  deliveredAt?: string | null;
  confirmedAt?: string | null;
  cancelledAt?: string | null;
  statusHistory: { status: string; at: string; note?: string }[];
  donation: {
    id: string;
    title: string;
    images: string[];
    category: string;
    servings: number;
    unit: string;
    area: string;
    pickupAddress?: string | null;
    contactNumber?: string | null;
    pickupStart: string;
    pickupDeadline: string;
    availableUntil: string;
    donorName?: string | null;
    donorPhone?: string | null;
  };
  request: {
    id: string;
    area: string;
    privateAddress?: string | null;
    contactNumber?: string | null;
    familyMembers?: number | null;
    requiredServings?: number | null;
    urgency: Urgency;
    preferences?: string | null;
    dietaryRestrictions?: string[];
    privateDescription?: string | null;
    receiverName?: string | null;
    receiverPhone?: string | null;
  };
  volunteer?: {
    id: string;
    name: string;
    phone?: string | null;
    transport?: string | null;
  } | null;
  viewer: Role;
  canAdvance: boolean;
  canConfirm: boolean;
  canCancel: boolean;
  canReport: boolean;
  reported: boolean;
};

export type MatchCandidateDTO = {
  candidateId: string;
  area: string;
  distanceKm: number;
  requiredServings: number;
  availableServings: number;
  urgency: Urgency;
  familyMembers?: number | null;
  waitingMinutes: number;
  reasons: string[];
  explanation?: string;
};

export type MatchResponse = {
  matchId: string;
  source: "GEMINI" | "FALLBACK";
  aiConfigured: boolean;
  model: string | null;
  fallbackReason?: string;
  donation: {
    id: string;
    title: string;
    servings: number;
    area: string;
    availableUntil: string;
    images: string[];
  };
  recommendation: MatchCandidateDTO;
  alternatives: MatchCandidateDTO[];
};

export type NotificationDTO = {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  link?: string;
  relatedRecordId?: string;
  isRead: boolean;
  createdAt: string;
};

export type ReportDTO = {
  id: string;
  relatedRecordId: string;
  relatedType: string;
  category: string;
  description: string;
  status: "OPEN" | "RESOLVED";
  createdAt: string;
  reporter?: { name: string; email: string } | null;
  recordTitle?: string | null;
  resolutionNote?: string;
};

export type AuditLogDTO = {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  reason?: string;
  createdAt: string;
  actor?: { name: string; email: string } | null;
};

export type AdminStats = {
  users: {
    total: number;
    donors: number;
    volunteers: number;
    verifiedVolunteers: number;
    pendingVolunteers: number;
    receivers: number;
  };
  donations: {
    total: number;
    available: number;
    active: number;
    delivered: number;
    cancelled: number;
    expired: number;
    mealsDelivered: number;
  };
  requests: {
    total: number;
    pendingReview: number;
    approved: number;
    matched: number;
    inProgress: number;
    completed: number;
    rejected: number;
    medicalPending: number;
  };
  deliveries: {
    total: number;
    active: number;
    completed: number;
  };
  charts: {
    monthly: { month: string; donations: number; deliveries: number; users: number }[];
    categories: { name: string; value: number }[];
    areas: { area: string; donations: number }[];
    requestCompletion: { completed: number; total: number; rate: number };
  };
  recentActivity: AuditLogDTO[];
};

export type PublicStats = {
  mealsDelivered: number;
  familiesSupported: number;
  activeVolunteers: number;
  successfulDeliveries: number;
  totalDonations: number;
  availableDonations: number;
};

export type Paginated<T> = {
  items: T[];
  total: number;
  page: number;
  pages: number;
};

export type ApiErrorBody = {
  error: string;
  code?: string;
  fields?: Record<string, string>;
};
