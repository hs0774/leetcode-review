import { z } from "zod";

export const difficulties = ["EASY", "OKAY", "HARD", "BRUTAL"] as const;
export const assistance = [
  "INDEPENDENT",
  "SMALL_HINT",
  "SIGNIFICANT_HELP",
  "SOLUTION",
] as const;
export const levels = ["Easy", "Medium", "Hard"] as const;

export const slugSchema = z
  .string()
  .max(200)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
// Unprefixed keys are the original LeetCode IDs in existing libraries and backups.
const problemKey = z.union([
  slugSchema,
  z
    .string()
    .startsWith("neetcode:")
    .refine((id) => slugSchema.safeParse(id.slice("neetcode:".length)).success),
]);
export function siteName(id: string) {
  return id.startsWith("neetcode:") ? "NeetCode" : "LeetCode";
}
const interval = z.int().min(1).max(180);
const day = z.iso.date();
const instant = z.iso.datetime({ precision: 3 });

export const detailsSchema = z.strictObject({
  slug: problemKey,
  title: z
    .string()
    .min(1)
    .max(200)
    .refine((t) => !!t.trim()),
  leetcodeDifficulty: z.enum(levels).nullable(),
  primaryPattern: z.string().max(80),
});
export const labelSchema = detailsSchema.pick({
  primaryPattern: true, leetcodeDifficulty: true,
});
export type ProblemLabels = z.infer<typeof labelSchema>;
export function sameLabels(a: ProblemLabels, b: ProblemLabels) {
  return a.primaryPattern === b.primaryPattern && a.leetcodeDifficulty === b.leetcodeDifficulty;
}
export const assessmentSchema = z.strictObject({
  userDifficulty: z.enum(difficulties),
  assistance: z.enum(assistance),
  note: z.string().max(500),
});
export const problemSchema = detailsSchema.extend({
  createdAt: instant,
  lastReviewedAt: instant,
  lastReviewedOn: day,
  lastObservationId: z.uuid(),
  reviewCount: z.int().positive(),
  nextReviewDate: day,
  intervalDays: interval,
  independentStreak: z.int().nonnegative(),
});
export const observationSchema = assessmentSchema.extend({
  id: z.uuid(),
  problemSlug: problemKey,
  sequence: z.int().positive(),
  kind: z.enum(["FIRST_SOLVE", "REVIEW"]),
  reviewedAt: instant,
  reviewedOn: day,
  previousIntervalDays: interval.nullable(),
  scheduledIntervalDays: interval,
  scheduledReviewDate: day,
  schedulerVersion: z.literal(1),
});
export type ProblemDetails = z.infer<typeof detailsSchema>;
export type Assessment = z.infer<typeof assessmentSchema>;
export type Problem = z.infer<typeof problemSchema>;
export type ReviewObservation = z.infer<typeof observationSchema>;
export type Entry = { problem: Problem; latest: ReviewObservation };
