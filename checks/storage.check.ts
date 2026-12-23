import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openLibrary, type Library } from "../src/storage/database";
import { identify } from "../src/integration/platforms";
import { validateBackup, type Backup } from "../src/storage/backup";
import { queue } from "../src/domain/queue";
import { localDay } from "../src/domain/dates";

const first = identify("https://leetcode.com/problems/two-sum/")!;
const second = identify(
  "https://leetcode.com/problems/minimum-window-substring/",
)!;
const rating = {
  userDifficulty: "HARD",
  assistance: "SIGNIFICANT_HELP",
  note: "try a map",
} as const;
const easy = {
  userDifficulty: "EASY",
  assistance: "INDEPENDENT",
  note: "",
} as const;
const date = (n: number) => new Date(2026, 2, n, 14);
let db: Library;
let name: string;
beforeEach(async () => {
  name = crypto.randomUUID();
  db = await openLibrary(name);
});
afterEach(() => {
  db.close();
  vi.restoreAllMocks();
});

it("persists immutable observations and separates official and learner difficulty", async () => {
  const problem = await db.record(
    { ...first, leetcodeDifficulty: "Easy", primaryPattern: "Hashing" },
    rating,
    undefined,
    date(7),
  );
  expect(problem.intervalDays).toBe(2);
  const [original] = await db.history(first.slug);
  db.close();
  db = await openLibrary(name);
  const details = { ...first, primaryPattern: "Arrays" };
  const next = await db.record(
    details,
    easy,
    problem.lastObservationId,
    date(9),
  );
  expect(next.intervalDays).toBe(5);
  const history = await db.history(first.slug);
  expect(history).toHaveLength(2);
  expect(history[1]).toEqual(original);
  expect(history[0]).toMatchObject({
    ...easy,
    kind: "REVIEW",
    previousIntervalDays: 2,
  });
  expect(validateBackup(await db.backup())).toBeDefined();
});
it("rejects a simultaneous duplicate, including in a second connection", async () => {
  const other = await openLibrary(name);
  try {
    for (const id of [undefined, "existing"]) {
      const expected = id ? (await db.list())[0]!.latest.id : undefined;
      const results = await Promise.allSettled(
        [db, other].map((connection) =>
          connection.record(first, rating, expected, date(1)),
        ),
      );
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    }
    expect(await db.history(first.slug)).toHaveLength(2);
  } finally {
    other.close();
  }
});
it("snoozes an overdue item only until tomorrow, preserving all evidence through restore", async () => {
  const p = await db.record(
    first,
    { ...easy, userDifficulty: "OKAY" },
    undefined,
    date(1),
  );
  const original = await db.history(first.slug);
  await expect(db.snooze(p, localDay(date(2)))).rejects.toThrow();
  await db.snooze(p, localDay(date(25)));
  await expect(db.snooze(p, localDay(date(25)))).rejects.toThrow();
  const snapshot = await db.backup();
  expect(snapshot.problems).toEqual([{ ...p, nextReviewDate: "2026-03-26" }]);
  expect(snapshot.observations).toEqual(original);
  await db.restore(snapshot, snapshot.problems);
  const entries = await db.list();
  expect(queue(entries, "Due today", "2026-03-25")).toHaveLength(0);
  expect(queue(entries, "Upcoming", "2026-03-25")).toEqual(entries);
  expect(queue(entries, "Due today", "2026-03-26")).toEqual(entries);
  const result = await db.record(first, easy, p.lastObservationId, date(26));
  expect(result.intervalDays).toEqual(63);
});
it("orders overdue, today, recent and alphabetical views", async () => {
  await db.record(first, rating, undefined, date(1));
  await db.record(second, rating, undefined, date(2));
  const entries = await db.list();
  expect(
    queue(entries, "Due today", "2026-03-04").map((e) => e.problem.slug),
  ).toEqual([first.slug, second.slug]);
  expect(queue(entries, "Recent", "2026-03-04")[0]?.problem.slug).toBe(
    second.slug,
  );
  expect(queue(entries, "All", "2026-03-04")[0]?.problem.slug).toBe(
    second.slug,
  );
});
it("round-trips a full backup, replaces unrelated records and rejects a stale restore preview", async () => {
  await db.record(first, rating, undefined, date(1));
  const original = await db.backup();
  await db.record(second, easy, undefined, date(2));
  await expect(db.restore(original, original.problems)).rejects.toThrow(
    /changed/,
  );
  expect(await db.list()).toHaveLength(2);
  await db.restore(
    JSON.parse(JSON.stringify(original)),
    (await db.backup()).problems,
  );
  expect(await db.backup()).toMatchObject({
    problems: original.problems,
    observations: original.observations,
  });
});
it("rejects malformed data without touching the current library", async () => {
  await db.record(first, rating, undefined, date(1));
  const snapshot = await db.backup();
  const badInputs: ((b: Backup) => void)[] = [
    (b) => b.problems.push(b.problems[0]!),
    (b) => b.observations.push(b.observations[0]!),
    (b) => b.observations.pop(),
    (b) => b.problems.pop(),
    (b) => b.observations[0]!.scheduledIntervalDays++,
    (b) => b.problems[0]!.independentStreak++,
    (b) => (b.problems[0]!.slug = "../test"),
    (b) => (b.problems[0]!.nextReviewDate = "2026-02-31"),
    (b) => b.observations[0]!.sequence++,
    (b) => Object.assign(b, { version: 3 }),
  ];
  for (const corrupt of badInputs) {
    const bad = structuredClone(snapshot);
    corrupt(bad);
    await expect(db.restore(bad, snapshot.problems)).rejects.toThrow();
  }
  expect((await db.backup()).observations).toEqual(snapshot.observations);
  expect((await db.backup()).problems).toEqual(snapshot.problems);
});
it("rolls back a failed write after both stores have been cleared", async () => {
  await db.record(first, rating, undefined, date(1));
  const snapshot = await db.backup();
  const replacement = structuredClone(snapshot);
  replacement.problems[0]!.title = "Changed";
  vi.spyOn(IDBObjectStore.prototype, "add").mockImplementationOnce(() => {
    throw new Error("Write failed");
  });
  await expect(db.restore(replacement, snapshot.problems)).rejects.toThrow(
    "Write failed",
  );
  expect((await db.backup()).problems).toEqual(snapshot.problems);
  expect((await db.backup()).observations).toEqual(snapshot.observations);
});

it("rolls back the new observation if updating the problem fails", async () => {
  const problem = await db.record(first, rating, undefined, date(1));
  const before = await db.backup();
  vi.spyOn(IDBObjectStore.prototype, "put").mockImplementationOnce(() => {
    throw new Error("Write failed");
  });
  await expect(
    db.record(first, easy, problem.lastObservationId, date(3)),
  ).rejects.toThrow("Write failed");
  expect(await db.backup()).toMatchObject({
    problems: before.problems,
    observations: before.observations,
  });
});

it("keeps a same-day retry as a separate observation without awarding extra growth", async () => {
  const p = await db.record(first, easy, undefined, date(1));
  const retry = await db.record(first, easy, p.lastObservationId, date(1));
  expect(retry).toMatchObject({
    reviewCount: 2,
    independentStreak: 1,
    intervalDays: 60,
    nextReviewDate: p.nextReviewDate,
  });
  const downgrade = await db.record(
    first,
    rating,
    retry.lastObservationId,
    date(1),
  );
  expect(downgrade).toMatchObject({
    reviewCount: 3,
    independentStreak: 0,
    intervalDays: 2,
  });
  expect(validateBackup(await db.backup()).observations).toHaveLength(3);
});

it("keeps the same slug independent by site across v1 and v2 restores", async () => {
  const nc = identify(
    "https://neetcode.io/problems/two-sum/history?submissionIndex=42",
  )!;
  await db.record(first, rating, undefined, date(1));
  const legacy = await db.backup();
  expect(legacy.version).toBe(1);
  await db.record(nc, easy, undefined, date(2));
  const mixed = await db.backup();
  expect(mixed.version).toBe(2);
  expect(() => validateBackup({ ...mixed, version: 1 })).toThrow();
  expect(await db.history(first.slug)).toEqual(legacy.observations);
  expect((await db.history(nc.slug))[0]?.scheduledIntervalDays).toBe(60);
  await db.restore(legacy, mixed.problems);
  expect(await db.history(nc.slug)).toHaveLength(0);
  await db.restore(mixed, (await db.backup()).problems);
  expect((await db.backup()).observations).toEqual(mixed.observations);
  expect((await db.list()).map((e) => e.problem.slug).sort()).toEqual([
    "neetcode:two-sum",
    "two-sum",
  ]);
});
