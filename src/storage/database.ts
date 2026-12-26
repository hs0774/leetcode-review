import { openDB, type DBSchema, type IDBPTransaction } from "idb";
import { localDay, plusDays } from "../domain/dates";
import {
  assessmentSchema,
  detailsSchema,
  labelSchema,
  sameLabels,
  type ProblemLabels,
  type Assessment,
  type Problem,
  type ProblemDetails,
  type ReviewObservation,
  type Entry,
} from "../domain/model";
import { schedule } from "../domain/scheduler";
import { validateBackup, type Backup } from "./backup";

interface ReviewDB extends DBSchema {
  problems: { key: string; value: Problem };
  observations: {
    key: string;
    value: ReviewObservation;
    indexes: { byProblem: string };
  };
}
const stores = ["problems", "observations"] as const;
type Write = IDBPTransaction<ReviewDB, typeof stores, "readwrite">;

export async function openLibrary(name = "revisit") {
  const db = await openDB<ReviewDB>(name, 1, {
    upgrade(db) {
      db.createObjectStore("problems", { keyPath: "slug" });
      db.createObjectStore("observations", { keyPath: "id" }).createIndex(
        "byProblem",
        "problemSlug",
      );
    },
  });

  async function write<T>(operation: (tx: Write) => Promise<T>): Promise<T> {
    const tx = db.transaction(stores, "readwrite");
    try {
      const result = await operation(tx);
      await tx.done;
      return result;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* An IndexedDB error may have already aborted it. */
      }
      await tx.done.catch(() => {});
      throw error;
    }
  }

  function record(
    input: ProblemDetails,
    rating: Assessment,
    expectedId: string | undefined,
    now = new Date(),
    expectedLabels?: ProblemLabels,
  ) {
    const details = detailsSchema.parse(input);
    const assessment = assessmentSchema.parse(rating);
    return write(async (tx) => {
      const problems = tx.objectStore("problems");
      const previous = await problems.get(details.slug);
      if (previous?.lastObservationId !== expectedId)
        throw new Error(
          "This history changed. Reopen the assessment to review the latest entry.",
        );
      if (previous && expectedLabels && !sameLabels(previous, expectedLabels))
        throw new Error("Problem labels changed. Reopen the assessment.");
      const today = localDay(now);
      const next = schedule(previous, assessment, today);
      const event: ReviewObservation = {
        ...assessment,
        id: crypto.randomUUID(),
        problemSlug: details.slug,
        sequence: (previous?.reviewCount ?? 0) + 1,
        kind: previous ? "REVIEW" : "FIRST_SOLVE",
        reviewedAt: now.toISOString(),
        reviewedOn: today,
        previousIntervalDays: previous?.intervalDays ?? null,
        scheduledIntervalDays: next.intervalDays,
        scheduledReviewDate: next.nextReviewDate,
        schedulerVersion: 1,
      };
      const problem: Problem = {
        ...details,
        ...next,
        createdAt: previous?.createdAt ?? event.reviewedAt,
        lastReviewedAt: event.reviewedAt,
        lastReviewedOn: today,
        lastObservationId: event.id,
        reviewCount: event.sequence,
      };
      await tx.objectStore("observations").add(event);
      await problems.put(problem);
      return problem;
    });
  }

  async function editLabels(expected: Problem, input: ProblemLabels) {
    const labels = labelSchema.parse(input);
    await write(async tx => {
      const store = tx.objectStore("problems");
      const current = await store.get(expected.slug);
      if (!current || current.lastObservationId !== expected.lastObservationId ||
          !sameLabels(current, expected))
        throw new Error("Problem changed. Reopen the label editor.");
      // Keep the live schedule, including any concurrent snooze.
      await store.put({ ...current, ...labels });
    });
  }

  async function snooze(expected: Problem, today = localDay()) {
    return write(async (tx) => {
      const store = tx.objectStore("problems");
      const problem = await store.get(expected.slug);
      if (
        !problem ||
        problem.lastObservationId !== expected.lastObservationId ||
        problem.nextReviewDate !== expected.nextReviewDate ||
        problem.nextReviewDate > today
      )
        throw new Error("This problem is no longer due. Refresh your queue.");
      await store.put({ ...problem, nextReviewDate: plusDays(today, 1) });
    });
  }

  async function list(): Promise<Entry[]> {
    const tx = db.transaction(stores);
    const problems = await tx.objectStore("problems").getAll();
    return Promise.all(
      problems.map(async (problem) => {
        const latest = await tx
          .objectStore("observations")
          .get(problem.lastObservationId);
        if (!latest) throw new Error("Missing review history.");
        return { problem, latest };
      }),
    );
  }
  async function history(slug: string) {
    const records = await db.getAllFromIndex("observations", "byProblem", slug);
    return records.sort((a, b) => b.sequence - a.sequence);
  }
  async function backup(): Promise<Backup> {
    const tx = db.transaction(stores);
    const [problems, observations] = await Promise.all([
      tx.objectStore("problems").getAll(),
      tx.objectStore("observations").getAll(),
    ]);
    return {
      format: "revisit",
      version: problems.some((p) => p.slug.includes(":")) ? 2 : 1,
      exportedAt: new Date().toISOString(),
      problems,
      observations,
    };
  }

  async function restore(input: unknown, expected: Problem[]) {
    const data = validateBackup(input);
    await write(async (tx) => {
      const problems = tx.objectStore("problems");
      const observations = tx.objectStore("observations");
      if (JSON.stringify(await problems.getAll()) !== JSON.stringify(expected))
        throw new Error(
          "Your library changed during preview. Select the backup again.",
        );
      await problems.clear();
      await observations.clear();
      await Promise.all([
        ...data.problems.map((p) => problems.add(p)),
        ...data.observations.map((o) => observations.add(o)),
      ]);
    });
  }
  return {
    problems: () => db.getAll("problems"),
    list,
    record,
    editLabels,
    snooze,
    history,
    backup,
    restore,
    close: () => db.close(),
  };
}
export type Library = Awaited<ReturnType<typeof openLibrary>>;
