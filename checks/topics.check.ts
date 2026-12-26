import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { suggestion, topicFor, topics } from "../src/domain/topics";
import { identify } from "../src/integration/platforms";
import { openLibrary } from "../src/storage/database";
import { validateBackup } from "../src/storage/backup";

const details = identify("https://leetcode.com/problems/two-sum/")!;
const rating = {
  userDifficulty: "HARD",
  assistance: "SOLUTION",
  note: "test",
} as const;
const labels = {
  primaryPattern: "My variant",
  leetcodeDifficulty: "Medium",
} as const;
const on = (n: number) => new Date(2026, 4, n, 10);

it("matches exact slugs and preserves site keys and unknowns", () => {
  expect(new Set(topics).size).toBe(18);
  const clone = structuredClone(details);
  expect(topicFor(details)).toBe("Arrays & Hashing");
  expect(suggestion("neetcode:two-integer-sum")).toEqual({
    topic: "Arrays & Hashing",
    level: "Easy",
  });
  expect(suggestion("neetcode:merge-sorted-lists")?.topic).toBe("Linked List");
  expect(suggestion("minimum-window-substring")?.level).toBe("Hard");
  expect(suggestion("two-sum-variant")).toBeUndefined();
  expect(topicFor({ ...details, slug: "two-sum-variant" })).toBe(
    "Unclassified",
  );
  expect(details).toEqual(clone);
});

it("prefers saved patterns, recognises aliases and retains custom topics", () => {
  for (const [pattern, topic] of [
    ["Hash map", "Arrays & Hashing"],
    ["1D DP", "1-D Dynamic Programming"],
    ["Sliding window", "Sliding Window"],
    ["My variant", "My variant"],
  ] as const) {
    const problem = { ...details, primaryPattern: pattern };
    expect(topicFor(problem)).toBe(topic);
    expect(problem.primaryPattern).toBe(pattern);
  }
});

it("editing labels after snooze keeps the live date and history through backup", async () => {
  const db = await openLibrary(crypto.randomUUID());
  try {
    const p = await db.record(details, rating, undefined, on(1));
    await db.snooze(p, "2026-05-02");
    const before = await db.backup();
    await db.editLabels(p, labels);
    const snapshot = await db.backup();
    const backup = validateBackup(snapshot);
    expect(backup.problems).toEqual([{ ...before.problems[0], ...labels }]);
    expect(backup.observations).toEqual(before.observations);
    expect(backup.observations[0]?.userDifficulty).toBe("HARD");
    expect(backup.version).toBe(1);
    await db.restore(backup, snapshot.problems);
    expect((await db.problems())[0]).toEqual(backup.problems[0]);
  } finally {
    db.close();
  }
});

it("rejects stale label edits, invalid inputs and assessments using stale labels", async () => {
  const db = await openLibrary(crypto.randomUUID());
  try {
    const p = await db.record(details, rating, undefined, on(1));
    await expect(
      db.editLabels(p, { ...labels, primaryPattern: "x".repeat(81) }),
    ).rejects.toThrow();
    await db.editLabels(p, labels);
    await expect(db.editLabels(p, labels)).rejects.toThrow(/changed/);
    await expect(
      db.record(details, rating, p.lastObservationId, on(2), p),
    ).rejects.toThrow(/labels changed/);
    expect(await db.history(p.slug)).toHaveLength(1);
    const current = (await db.problems())[0]!;
    await db.record(
      { ...details, ...labels },
      rating,
      p.lastObservationId,
      on(2),
      current,
    );
    await expect(db.editLabels(current, labels)).rejects.toThrow(/changed/);
  } finally {
    db.close();
  }
});
