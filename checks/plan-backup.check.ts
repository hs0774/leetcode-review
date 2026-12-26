import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Plan, Unrated } from "../src/domain/planning";
import { identify } from "../src/integration/platforms";
import { validateBackup } from "../src/storage/backup";
import { openLibrary, type Library } from "../src/storage/database";
import { addUnrated, editDraftLabels, planKey, setVideoChoice, withCurrentDraft } from "../src/storage/plan";
import { exportPlans, previewPlans } from "../src/storage/plan-backup";

const first = identify("https://leetcode.com/problems/two-sum/")!;
const second = identify("https://neetcode.io/problems/two-sum")!;
const rating = {
  userDifficulty: "OKAY",
  assistance: "INDEPENDENT",
  note: "fixture",
} as const;
const item: Unrated = {
  ...first,
  title: "My edited title",
  solvedOn: "2024-01-03",
  nextReviewDate: "2027-01-12",
};
const other: Unrated = { ...item, ...second, solvedOn: null };
const file = (plans: Unrated[]) => ({
  format: "revisit-unrated",
  version: 1,
  plans,
  exportedAt: "2026-01-02T12:34:56.000Z",
});
let db: Library;
let plan: Plan;
const write = vi.fn(async (value: Record<string, Plan>) => {
  expect(Object.keys(value)).toEqual([planKey]);
  plan = structuredClone(value[planKey]!);
});

beforeEach(async () => {
  db = await openLibrary(crypto.randomUUID());
  plan = {
    daily: { time: "08:15", count: 3, weekdays: true },
    order: { "2024-01-01": ["one", "two"] },
    session: { day: "2024-01-01", slugs: ["one", "two"], index: 1 },
    lastOpened: "2024-01-01",
    unrated: [],
  };
  write.mockClear();
  vi.stubGlobal("chrome", {
    storage: {
      local: {
        get: async (key: string) => {
          expect(key).toBe(planKey);
          return { [key]: structuredClone(plan) };
        },
        set: write,
      },
    },
  });
  vi.stubGlobal("navigator", {
    locks: {
      request: (key: string, run: () => unknown) => {
        expect(key).toBe(planKey);
        return run();
      },
    },
  });
});
afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
});

it("isolates teacher selection from stale writes, order, daily sessions and review backups", async () => {
  plan.unrated = [other];
  plan.videoIds = { [item.slug]: "g_12345-ABC" };
  await db.record(first, rating, undefined);
  const history = await db.backup();
  const before = structuredClone(plan);
  await setVideoChoice("neetcode", { instructor: "Greg Hogg" });
  await expect(setVideoChoice("neetcode", "all")).rejects.toThrow(/preference changed/);
  expect(plan).toEqual({ ...before, videoChoice: { instructor: "Greg Hogg" } });
  expect(write).toHaveBeenCalledTimes(1);
  expect(await db.backup()).toMatchObject({ ...history, exportedAt: expect.any(String) });
  expect(await exportPlans(db)).toEqual({ ...file([other]), exportedAt: expect.any(String) });
  await setVideoChoice({ instructor: "Greg Hogg" }, "neetcode");
  expect(plan).toEqual(before);
});

it("round-trips site-specific plans and edited dates without exporting settings or inventing evidence", async () => {
  plan.unrated = [item, other];
  plan.videoIds = { [item.slug]: "g_12345-ABC" };
  const saved = JSON.parse(JSON.stringify(await exportPlans(db)));
  expect(saved).toEqual({
    ...file([item, other]),
    exportedAt: expect.any(String),
  });
  expect(() => validateBackup(saved)).toThrow();
  plan.unrated = [];
  const before = structuredClone(plan);
  const preview = await previewPlans(db, saved);
  expect(preview).toMatchObject({ total: 2, missing: 2 });
  expect(write).not.toHaveBeenCalled();
  expect(await preview.restore()).toBe(2);
  expect(plan).toEqual({ ...before, unrated: [item, other] });
  expect(await preview.restore()).toBe(0);
  expect(write).toHaveBeenCalledTimes(1);
  expect(await db.backup()).toMatchObject({ problems: [], observations: [] });
});

it("preserves existing plans, hides shadowed drafts and leaves assessed history intact", async () => {
  await db.record(first, rating, undefined);
  plan.unrated = [
    item,
    { ...other, title: "Keep me", nextReviewDate: "2030-04-01" },
  ];
  const before = await db.backup();
  const third = { ...item, slug: "third" };
  const existing = structuredClone(plan);
  expect((await exportPlans(db)).plans).toEqual([plan.unrated[1]]);
  const preview = await previewPlans(db, file([item, other, third]));
  expect(preview.missing).toBe(1);
  expect(await preview.restore()).toBe(1);
  expect(plan).toEqual({ ...existing, unrated: [...existing.unrated, third] });
  expect(await db.backup()).toMatchObject({
    problems: before.problems,
    observations: before.observations,
  });
});

it("rechecks both stores and never adds an item excluded at preview", async () => {
  plan.unrated = [{ ...item, slug: "excluded" }];
  const preview = await previewPlans(db, file([item, other, ...plan.unrated]));
  expect(preview.missing).toBe(2);
  plan.unrated = [];
  await db.record(first, rating, undefined);
  const changed = { ...other, title: "Concurrent addition" };
  await addUnrated(db, [changed]);
  expect(await preview.restore()).toBe(0);
  expect(write).toHaveBeenCalledTimes(1);
  expect(plan.unrated).toEqual([changed]);
  expect(await db.history(first.slug)).toHaveLength(1);
});

it("rejects malformed, mixed, duplicate and unsupported files before any write", async () => {
  const valid = file([item]);
  for (const invalid of [
    { ...valid, version: 2 },
    { ...valid, format: "revisit" },
    { ...valid, observations: [] },
    { ...valid, daily: plan.daily },
    file([item, item]),
    file([{ ...item, slug: "neetcode:../x" }]),
    file([{ ...item, solvedOn: "2025-02-29" }]),
    file([item, { ...other, nextReviewDate: "2026-04-31" }]),
    { ...valid, plans: [{ ...item, ...rating }] },
  ])
    await expect(previewPlans(db, invalid)).rejects.toThrow();
  expect(write).not.toHaveBeenCalled();
  expect(await db.problems()).toEqual([]);
});

it("keeps labels on the right site and protects concurrent first ratings", async () => {
  const labels = { primaryPattern: "Greedy", leetcodeDifficulty: "Hard" } as const;
  plan.unrated = [item, other];
  plan.showTopic = true;
  plan.showDifficulty = false;
  await editDraftLabels(db, item, labels);
  const saved = { ...item, ...labels };
  expect(await exportPlans(db)).toMatchObject({plans: [saved, other]});
  expect((await db.backup()).observations).toEqual([]);
  await expect(editDraftLabels(db, item, labels)).rejects.toThrow(/changed/);
  const record = vi.fn(async () => db.record(first, rating, undefined));
  await expect(withCurrentDraft(item, record)).rejects.toThrow(/changed/);
  expect(record).not.toHaveBeenCalled();
  await withCurrentDraft(saved, () => db.record({...first, ...labels}, rating, undefined));
  await expect(editDraftLabels(db, saved, labels)).rejects.toThrow(/changed/);
  expect((await db.backup()).observations).toHaveLength(1);
  expect((await exportPlans(db)).plans).toEqual([other]);
});

it("reports storage failures without a partial import", async () => {
  const before = structuredClone(plan);
  const preview = await previewPlans(db, file([item, other]));
  write.mockRejectedValueOnce(new Error("Storage full"));
  await expect(preview.restore()).rejects.toThrow("Storage full");
  expect(plan).toEqual(before);
  expect(await db.problems()).toEqual([]);
});

it("keeps v1 and v2 review restores separate from plan imports", async () => {
  plan.unrated = [{ ...item, slug: "planned-only" }];
  const before = structuredClone(plan);
  for (const [version, details] of [
    [1, first],
    [2, second],
  ] as const) {
    await db.record(details, rating, undefined);
    const backup = await db.backup();
    expect(backup.version).toBe(version);
    await expect(previewPlans(db, backup)).rejects.toThrow();
    await db.restore(backup, backup.problems);
    expect(await db.list()).toHaveLength(version);
    expect(plan).toEqual(before);
  }
  expect(write).not.toHaveBeenCalled();
});
