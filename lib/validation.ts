import { z } from "zod";
import { AREA_NAMES } from "./areas";
import {
  ALLERGENS,
  FOOD_CATEGORIES,
  MAX_DONATION_IMAGES,
  MAX_MEDICAL_DOCUMENTS,
  MEDICAL_CATEGORIES,
  QUANTITY_UNITS,
  TRANSPORT_OPTIONS,
} from "./foodOptions";

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_REGEX = /^\+?[0-9][0-9 -]{7,17}$/;

const name = z.string().trim().min(2, "Enter your full name.").max(100, "Name is too long.");
const email = z
  .string()
  .trim()
  .max(254, "Email is too long.")
  .regex(EMAIL_REGEX, "Enter a valid email address.");
const phone = z
  .string()
  .trim()
  .regex(PHONE_REGEX, "Enter a valid phone number (e.g. 0300 1234567).");
const area = z
  .string()
  .trim()
  .refine((value) => AREA_NAMES.includes(value), "Choose a Karachi area from the list.");
const password = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password is too long.");
const trimmed = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label} is required.`)
    .max(max, `${label} is too long.`);

export const roleSchema = z.enum(["DONOR", "VOLUNTEER", "RECEIVER"]);

export const signupSchema = z
  .object({
    name,
    email,
    phone,
    password,
    confirmPassword: z.string().optional(),
    role: roleSchema,
    city: z.string().trim().max(60).optional().default("Karachi"),
    area,
    terms: z.boolean().refine((value) => value === true, {
      message: "Please accept the terms to create an account.",
    }),
    transport: z
      .enum(TRANSPORT_OPTIONS.map((option) => option.value) as [string, ...string[]])
      .optional(),
    availability: z.string().trim().max(120).optional(),
  })
  .refine((data) => !data.confirmPassword || data.confirmPassword === data.password, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password.").max(128),
  remember: z.boolean().optional().default(false),
});

export const completeProfileSchema = z.object({
  role: roleSchema.optional(),
  phone: z.union([phone, z.literal("")]).optional(),
  area: z.union([area, z.literal("")]).optional(),
  city: z.string().trim().max(60).optional(),
  transport: z
    .enum(TRANSPORT_OPTIONS.map((option) => option.value) as [string, ...string[]])
    .optional(),
  availability: z.string().trim().max(120).optional(),
  serviceArea: z.string().trim().max(80).optional(),
});

export const profileSchema = z.object({
  name,
  phone: z.union([phone, z.literal("")]).optional(),
  area: z.union([area, z.literal("")]).optional(),
  city: z.string().trim().max(60).optional(),
  avatar: z.string().max(3_000_000).optional(),
  transport: z
    .enum(TRANSPORT_OPTIONS.map((option) => option.value) as [string, ...string[]])
    .optional(),
  availability: z.string().trim().max(120).optional(),
  serviceArea: z.string().trim().max(80).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(128),
  newPassword: password,
});

export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/i, "This reset link is invalid."),
  password,
});

const isoDate = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), "Enter a valid date and time.");

const latLng = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  })
  .optional()
  .nullable();

export const donationSchema = z.object({
  title: trimmed(3, 120, "Food title"),
  description: trimmed(10, 1500, "Description"),
  category: z.enum(FOOD_CATEGORIES),
  images: z.array(z.string().max(3_000_000)).max(MAX_DONATION_IMAGES, "Too many images.").default([]),
  quantity: z.coerce.number().positive("Quantity must be greater than zero.").max(100000),
  unit: z.enum(QUANTITY_UNITS),
  servings: z.coerce
    .number()
    .int("Servings must be a whole number.")
    .min(1, "Servings must be at least 1.")
    .max(5000, "Servings look too high."),
  preparationTime: isoDate.optional().nullable(),
  pickupStart: isoDate,
  pickupDeadline: isoDate,
  availableUntil: isoDate,
  area,
  pickupAddress: trimmed(5, 300, "Pickup address"),
  contactNumber: phone,
  location: latLng,
  packaging: z.string().trim().max(60).optional(),
  allergens: z.array(z.enum(ALLERGENS)).max(ALLERGENS.length).default([]),
  allergensSpecified: z.boolean().optional().default(false),
  dietaryInformation: z.string().trim().max(500).optional(),
  specialInstructions: z.string().trim().max(500).optional(),
});

export const donationUpdateSchema = donationSchema.partial();

const documentSchema = z.object({
  name: z.string().trim().min(1).max(120),
  dataUrl: z.string().max(2_000_000),
});

export const requestSchema = z
  .object({
    requestType: z.enum(["FOOD", "MEDICAL"]),
    area,
    privateAddress: trimmed(5, 300, "Delivery address"),
    contactNumber: phone,
    urgency: z.enum(["NORMAL", "URGENT"]).default("NORMAL"),
    privateDescription: z.string().trim().max(800).optional(),
    location: latLng,
    requiredDate: isoDate.optional().nullable(),
    familyMembers: z.coerce.number().int().min(1).max(60).optional(),
    requiredServings: z.coerce.number().int().min(1).max(1000).optional(),
    preferences: z.string().trim().max(80).optional(),
    dietaryRestrictions: z.array(z.enum(ALLERGENS)).max(ALLERGENS.length).default([]),
    medicalCategory: z.enum(MEDICAL_CATEGORIES).optional(),
    requiredAssistance: z.string().trim().max(1000).optional(),
    documents: z.array(documentSchema).max(MAX_MEDICAL_DOCUMENTS).default([]),
  })
  .superRefine((data, ctx) => {
    if (data.requestType === "FOOD") {
      if (!data.familyMembers) {
        ctx.addIssue({ code: "custom", path: ["familyMembers"], message: "Enter the number of family members." });
      }
      if (!data.requiredServings) {
        ctx.addIssue({ code: "custom", path: ["requiredServings"], message: "Enter the number of servings required." });
      }
      if (!data.requiredDate) {
        ctx.addIssue({ code: "custom", path: ["requiredDate"], message: "Choose when the food is needed." });
      }
    } else {
      if (!data.medicalCategory) {
        ctx.addIssue({ code: "custom", path: ["medicalCategory"], message: "Choose an assistance category." });
      }
      if (!data.requiredAssistance || data.requiredAssistance.length < 5) {
        ctx.addIssue({ code: "custom", path: ["requiredAssistance"], message: "Describe the assistance required." });
      }
    }
  });

export const requestUpdateSchema = requestSchema;

export const deliveryStatusSchema = z.object({
  status: z.enum(["PICKED_UP", "IN_TRANSIT", "DELIVERED"]),
  note: z.string().trim().max(300).optional(),
});

export const reportSchema = z.object({
  relatedRecordId: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid record."),
  relatedType: z.enum(["DONATION", "DELIVERY", "REQUEST"]),
  category: z.enum(["FOOD_QUALITY", "SAFETY", "NO_SHOW", "WRONG_ADDRESS", "HARASSMENT", "OTHER"]),
  description: z.string().trim().min(10, "Describe the issue in at least 10 characters.").max(800),
});

export const adminUserActionSchema = z.object({
  action: z.enum(["VERIFY_VOLUNTEER", "REVOKE_VOLUNTEER", "SUSPEND", "RESTORE", "CHANGE_ROLE"]),
  reason: z.string().trim().max(300).optional(),
  role: z.enum(["DONOR", "VOLUNTEER", "RECEIVER"]).optional(),
});

export const adminRequestActionSchema = z.object({
  action: z.enum(["START_REVIEW", "APPROVE", "REJECT"]),
  reason: z.string().trim().max(300).optional(),
});

export const aiConfirmSchema = z.object({
  matchId: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid match."),
  candidateId: z.string().trim().max(40).optional(),
});

export function firstIssue(error: z.ZodError): { message: string; fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    if (!fields[key]) fields[key] = issue.message;
  }
  return {
    message: error.issues[0]?.message ?? "Please check the form and try again.",
    fields,
  };
}
