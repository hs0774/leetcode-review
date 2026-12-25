import { z } from "zod";
import { detailsSchema } from "../domain/model";
import { pending } from "../domain/planning";
import type { Library } from "./database";
import { addUnrated, loadPlan, missingUnrated } from "./plan";

export const planFormat = "revisit-unrated";
const schema = z.strictObject({
  format: z.literal(planFormat),
  version: z.literal(1),
  exportedAt: z.iso.datetime({ precision: 3 }),
  plans: z.array(
    detailsSchema.extend({
      solvedOn: z.iso.date().nullable(),
      nextReviewDate: z.iso.date(),
    }),
  ),
});

function validate(value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new Error(
      "Invalid or unsupported Unrated backup. Nothing was added.",
    );
  const { plans } = result.data;
  if (new Set(plans.map((p) => p.slug)).size !== plans.length)
    throw new Error("Duplicate problems in Unrated backup. Nothing was added.");
  return result.data;
}

export async function exportPlans(db: Library) {
  return validate({
    format: planFormat,
    version: 1,
    exportedAt: new Date().toISOString(),
    plans: pending(await loadPlan(), await db.problems()),
  });
}

export async function previewPlans(db: Library, value: unknown) {
  const { plans } = validate(value);
  const additions = await missingUnrated(db, await loadPlan(), plans);
  return {
    total: plans.length,
    missing: additions.length,
    // Only these previewed items can be added, even if a conflict disappears.
    restore: () => addUnrated(db, additions),
  };
}
