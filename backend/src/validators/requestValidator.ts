import { z } from "zod";

const bloodTypeSchema = z.enum(
  [
    "A_POSITIVE",
    "A_NEGATIVE",
    "B_POSITIVE",
    "B_NEGATIVE",
    "AB_POSITIVE",
    "AB_NEGATIVE",
    "O_POSITIVE",
    "O_NEGATIVE",
  ],
  {
    error: (issue) =>
      issue.input === undefined
        ? "bloodType is required"
        : "Invalid blood type",
  },
);

export const createRequestSchema = z.object({
  body: z.object({
    bloodType: bloodTypeSchema,

    urgency: z.enum(["NORMAL", "URGENT", "CRITICAL"]).default("NORMAL"),

    unitsNeeded: z
      .number()
      .int("Units needed must be a whole number")
      .min(1, "At least 1 unit is required")
      .max(50, "A maximum of 50 units can be requested at once"),

    notes: z
      .string()
      .trim()
      .max(500, "Notes cannot exceed 500 characters")
      .optional(),
    patientName: z
      .string()
      .trim()
      .min(2, "Patient name must contain at least 2 characters")
      .max(100),
    patientAge: z
      .number()
      .int("Patient age must be a whole number")
      .min(0, "Patient age cannot be negative")
      .max(120, "Patient age cannot exceed 120")
      .optional(),
    patientGender: z.enum(["MALE", "FEMALE"]),
    patientReferenceNo: z
      .string()
      .trim()
      .min(1, "Patient reference number is required")
      .max(50),
    ward: z.string().trim().min(1, "Ward is required").max(100),
  }),
});

export const approveRequestSchema = z.object({
  params: z.object({
    id: z.uuid("Invalid request ID"),
  }),

  body: z.object({
    donorId: z.uuid("Invalid donor ID"),
  }),
});

export const rejectRequestSchema = z.object({
  params: z.object({
    id: z.uuid("Invalid request ID"),
  }),
});

export const createInvitationsSchema = z.object({
  params: z.object({
    id: z.uuid("Invalid blood request ID"),
  }),
  body: z.object({
    donorIds: z
      .array(z.uuid("Each donor ID must be a valid UUID"))
      .min(1, "Select at least one donor")
      .max(50, "You can invite at most 50 donors at once")
      .refine(
        (donorIds) => new Set(donorIds).size === donorIds.length,
        "Duplicate donor IDs are not allowed",
      ),
  }),
});

export const requestIdSchema = z.object({
  params: z.object({
    id: z.string().uuid("Invalid request ID"),
  }),
});
