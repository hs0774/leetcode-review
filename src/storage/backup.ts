import { z } from "zod";
import {
  observationSchema,
  problemSchema,
  type Problem,
} from "../domain/model";
import { schedule } from "../domain/scheduler";

const schema = z.strictObject({
  format: z.literal("revisit"),
  version: z.literal([1, 2]),
  exportedAt: z.iso.datetime({ precision: 3 }),
  problems: z.array(problemSchema),
  observations: z.array(observationSchema),
});
export type Backup = z.infer<typeof schema>;

export function validateBackup(value: unknown): Backup {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new Error("This file is not a supported Revisit backup.");
  const data = result.data;
  const problems = new Map(data.problems.map((p) => [p.slug, p]));
  const ids = new Set<string>();
  const states = new Map<
    string,
    Pick<
      Problem,
      | "intervalDays"
      | "independentStreak"
      | "lastReviewedOn"
      | "lastReviewedAt"
      | "lastObservationId"
      | "createdAt"
      | "reviewCount"
      | "nextReviewDate"
    >
  >();
  const invalid = () =>
    new Error(
      "Incomplete or inconsistent review history. Nothing was replaced.",
    );
  if (data.version === 1 && data.problems.some((p) => p.slug.includes(":")))
    throw invalid();
  if (problems.size !== data.problems.length) throw invalid();

  // Verify every link in the review history before opening a write transaction.
  for (const event of [...data.observations].sort(
    (a, b) => a.sequence - b.sequence,
  )) {
    const slug = event.problemSlug;
    const previous = states.get(slug);
    if (
      !problems.has(slug) ||
      ids.has(event.id) ||
      event.sequence !== (previous?.reviewCount ?? 0) + 1 ||
      event.kind !== (previous ? "REVIEW" : "FIRST_SOLVE") ||
      event.previousIntervalDays !== (previous?.intervalDays ?? null)
    )
      throw invalid();
    ids.add(event.id);
    const expected = schedule(previous, event, event.reviewedOn);
    if (
      expected.intervalDays !== event.scheduledIntervalDays ||
      expected.nextReviewDate !== event.scheduledReviewDate
    )
      throw invalid();
    states.set(slug, {
      ...expected,
      lastReviewedOn: event.reviewedOn,
      lastReviewedAt: event.reviewedAt,
      lastObservationId: event.id,
      createdAt: previous?.createdAt ?? event.reviewedAt,
      reviewCount: event.sequence,
    });
  }
  for (const problem of data.problems) {
    const state = states.get(problem.slug);
    if (!state) throw invalid();
    // A snooze may move the operational date forward, never backward.
    const { nextReviewDate, ...evidence } = state;
    if (
      problem.nextReviewDate < nextReviewDate ||
      Object.entries(evidence).some(
        ([key, value]) => problem[key as keyof Problem] !== value,
      )
    )
      throw invalid();
  }
  return data;
}
