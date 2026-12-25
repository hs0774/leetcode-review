import { describe, expect, it } from "vitest";
import { localDay } from "../src/domain/dates";
import {
  canOpen, nextIndex, nextRun, selectDaily, sessionIndex, slides, type Plan, type Unrated,
} from "../src/domain/planning";
import { queue } from "../src/domain/queue";
import { older, parseSolves } from "../src/integration/past-solves";
import { identify } from "../src/integration/platforms";

const day = "2026-03-06";
const tomorrow = "2026-03-07";
const item = (slug: string, nextReviewDate = day): Unrated => ({
  ...identify(`https://leetcode.com/problems/${slug}/`)!,
  solvedOn: null,
  nextReviewDate,
});
const plan = (): Plan => ({
  daily: { time: "09:00", count: 2, weekdays: false },
  order: {},
  unrated: [],
});

describe("surfacing without rescheduling", () => {
  it("keeps overdue priority by default and never pulls future items forward", () => {
    const items = [item("future", tomorrow), item("old", "2026-03-03"), item("due")];
    const p = plan();
    p.order[day] = ["future"];
    expect(selectDaily(items, p, day)).toEqual(["old", "due"]);
    expect(selectDaily([], p, day)).toEqual([]);
    delete p.daily;
    expect(selectDaily(items, p, day)).toEqual([]);
  });
  it("persists a display preference for one day only", () => {
    const p = plan();
    const items = [item("two-sum", tomorrow), item("merge-sorted-lists", tomorrow)];
    const before = structuredClone(items);
    p.order[tomorrow] = ["two-sum", "merge-sorted-lists"];
    expect(slides(items, p, tomorrow, day)[0]?.slug).toBe("two-sum");
    p.order[tomorrow].reverse();
    p.daily!.count = 1;
    expect(selectDaily(items, p, tomorrow)).toEqual(["merge-sorted-lists"]);
    const rows = items.map(problem => ({ problem, latest: null }));
    expect(queue(rows, "Upcoming", day, p.order)[0]?.problem.slug).toBe("merge-sorted-lists");
    expect(queue(rows, "Recent", day)).toEqual([]);
    expect(items).toEqual(before);
  });
  it("advances past snoozed, missing and already rated items without mutating them", () => {
    const items = [item("one"), item("later", tomorrow), item("rated", tomorrow), item("two")];
    const before = structuredClone(items);
    const session = { day, slugs: ["one", "later", "gone", "rated", "two"], index: 0 };
    expect(nextIndex(session, items)).toBe(4);
    expect(nextIndex({...session, index: 4}, items)).toBe(5);
    expect(items).toEqual(before);
    expect(session.index).toBe(0);
  });
  it("uses the next local time across a weekend and DST", () => {
    const friday = new Date(2026, 2, 6, 9, 1);
    const result = new Date(nextRun({ time: "09:00", count: 1, weekdays: true }, friday));
    expect(localDay(result)).toBe("2026-03-09");
    expect(result.getHours()).toBe(9);
  });
  it("resumes at the next due member without rewinding, backfilling, or losing Next after a save", () => {
    const session = { day, slugs: ["skipped", "saved", "missing", "snoozed", "last"], index: 1 };
    const items = [
      item("skipped"), item("saved", tomorrow), item("snoozed", tomorrow),
      item("last"), item("newly-added"),
    ];
    const original = structuredClone({ session, items });
    expect(sessionIndex(session, items)).toBe(4);
    expect(sessionIndex(session, items, "saved")).toBe(1);
    expect(sessionIndex(session, items, "last")).toBe(4);
    expect(sessionIndex(session, items, "skipped")).toBe(4);
    expect({ session, items }).toEqual(original);
    items[3]!.nextReviewDate = tomorrow;
    expect(sessionIndex(session, items)).toBe(session.slugs.length);
    expect(sessionIndex(session, items, "last")).toBe(4);
    expect(nextIndex({ ...session, index: 4 }, items)).toBe(5);
  });
  it("never bypasses a due problem or automatically opens a weekend on weekdays mode", () => {
    const session = { day, slugs: ["first", "other"], index: 0 };
    expect(sessionIndex(session, [item("first"), item("other")], "other")).toBe(0);
    const weekend = new Date(2026, 2, 7, 9);
    const p = plan();
    p.daily!.weekdays = true;
    expect(canOpen(p, weekend.getTime(), weekend)).toBe(false);
    p.daily!.weekdays = false;
    expect(canOpen(p, weekend.getTime(), weekend)).toBe(true);
    expect(selectDaily([item("tomorrow", tomorrow)], p, day)).toEqual([]);
  });
  it("rejects disabled, duplicate, changed-time and stale alarms", () => {
    const now = new Date(2026, 2, 6, 9);
    const time = now.getTime();
    const p = plan();
    expect(canOpen(p, time, now)).toBe(true);
    expect(canOpen(p, time, new Date(time + 15 * 60_000))).toBe(false);
    expect(canOpen(p, time - 60_000, now)).toBe(false);
    p.lastOpened = day;
    expect(canOpen(p, time, now)).toBe(false);
    expect(canOpen({ order: {}, unrated: [] }, time, now)).toBe(false);
  });
});

describe("past solves", () => {
  it("previews 150 problems with no invented ratings", () => {
    const text = Array.from({length: 150}, (_, i) =>
      `https://leetcode.com/problems/example-${i}/`).join("\n");
    const result = parseSolves(text, day, new Set());
    expect(result.items).toHaveLength(150);
    for (const row of result.items) {
      expect(row.solvedOn).toBeNull();
      expect(older(row, day)).toBe(true);
      expect(row).not.toHaveProperty("userDifficulty");
      expect(row).not.toHaveProperty("assistance");
      expect(row).not.toHaveProperty("intervalDays");
    }
  });
  it("uses the latest known date per site, skips existing rows and invalid dates", () => {
    const text = [
      "| [Two Sum](https://leetcode.com/problems/two-sum/) | [1](solutions/two-sum/) | [2025-01-01 · Python](solutions/two-sum/2025-01-01_1.py) |",
      "https://leetcode.com/problems/two-sum/description/ 2026-03-05",
      "https://neetcode.io/problems/two-sum 2026-02-04",
      "https://leetcode.com/problems/known/",
      "https://leetcode.com/problems/bad/ 2026-02-30",
      "https://example.org/problems/foo/",
      "https://leetcode.com/problems/later/ 2026-03-07",
    ].join("\n");
    const result = parseSolves(text, day, new Set(["known"]));
    expect(result).toMatchObject({duplicates: 1, tracked: 1, invalid: 3});
    expect(result.items.map(p => p.slug)).toEqual(["two-sum", "neetcode:two-sum"]);
    expect(result.items[0]?.solvedOn).toBe("2026-03-05");
    expect(older(result.items[0]!, day)).toBe(false);
    expect(older(result.items[1]!, day)).toBe(true);
  });
});
