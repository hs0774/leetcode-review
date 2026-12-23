import { describe, it, expect } from "vitest";
import { assistance, difficulties, type Assessment } from "../src/domain/model";
import { schedule } from "../src/domain/scheduler";
import { daysBetween, plusDays, localDay } from "../src/domain/dates";
import { identify, problemUrl } from "../src/integration/platforms";
const day = "2026-03-07";
const rate = (
  userDifficulty: Assessment["userDifficulty"],
  help: Assessment["assistance"] = "INDEPENDENT",
) => ({ userDifficulty, assistance: help });
const prior = (intervalDays: number, independentStreak = 0) => ({
  intervalDays,
  independentStreak,
  lastReviewedOn: day,
});
const easy = rate("EASY");
const poor = rate("HARD", "SIGNIFICANT_HELP");

describe("first assessments", () => {
  const expected = [
    [60, 14, 3, 1],
    [21, 7, 2, 1],
    [7, 4, 2, 1],
    [3, 2, 1, 1],
  ];
  difficulties.forEach((difficulty, i) =>
    assistance.forEach((help, j) => {
      it(`${difficulty} and ${help}`, () => {
        const result = schedule(undefined, rate(difficulty, help), day);
        expect(result.intervalDays).toBe(expected[i]![j]);
        expect(result.independentStreak).toBe(i < 2 && j === 0 ? 1 : 0);
        expect(result.nextReviewDate).toBe(plusDays(day, expected[i]![j]!));
      });
    }),
  );
});
describe("new evidence", () => {
  it("recovers from early difficulty and responds immediately to a late lapse", () => {
    let today = day;
    let previous: ReturnType<typeof prior> | undefined;
    const progression = [
      poor,
      rate("HARD"),
      rate("OKAY"),
      easy,
      easy,
      easy,
      poor,
      rate("OKAY"),
    ].map((rating) => {
      const result = schedule(previous, rating, today);
      previous = { ...result, lastReviewedOn: today };
      today = result.nextReviewDate;
      return result.intervalDays;
    });
    expect(progression).toEqual([2, 3, 6, 18, 54, 162, 2, 4]);
  });
  it("caps streaks, limits developing reviews and resets success after hints", () => {
    const due = plusDays(day, 120);
    expect(schedule(prior(120, 2), easy, due).intervalDays).toBe(180);
    expect(
      schedule(prior(120, 2), rate("EASY", "SMALL_HINT"), due),
    ).toMatchObject({ intervalDays: 21, independentStreak: 0 });
    expect(
      schedule(prior(10, 2), rate("OKAY", "SMALL_HINT"), due).intervalDays,
    ).toBe(13);
    expect(
      schedule(prior(10, 2), rate("HARD", "SMALL_HINT"), due).intervalDays,
    ).toBe(4);
    expect(
      schedule(prior(120, 8), rate("BRUTAL", "SOLUTION"), due).intervalDays,
    ).toBe(1);
  });
  it("caps the growth basis at elapsed days or the prior interval, whichever is smaller", () => {
    expect(schedule(prior(60, 1), easy, plusDays(day, 2)).intervalDays).toBe(6);
    expect(schedule(prior(7), easy, plusDays(day, 70)).intervalDays).toBe(18);
  });
  it("cannot gain interval or independent streak on the same day", () => {
    expect(schedule(prior(14, 1), easy, day)).toMatchObject({
      intervalDays: 14,
      independentStreak: 1,
    });
    expect(schedule(prior(14, 1), poor, day)).toMatchObject({
      intervalDays: 2,
      independentStreak: 0,
    });
    expect(schedule(prior(1), poor, day).intervalDays).toBe(1);
  });
  it("uses local calendar days through leap years, DST and year rollover", () => {
    expect(plusDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(plusDays("2026-12-31", 1)).toBe("2027-01-01");
    for (const [month, date] of [
      [2, 8],
      [10, 1],
    ] as const) {
      const before = localDay(new Date(2026, month, date, 0, 30));
      const after = localDay(new Date(2026, month, date + 1, 0, 30));
      expect(daysBetween(before, after)).toBe(1);
      expect(plusDays(before, 1)).toBe(after);
    }
  });
});
describe("LeetCode capture", () => {
  it.each(["", "description/?env=foo", "submissions/12345/", "editorial/#a"])(
    "normalizes routes %s",
    (suffix) => {
      expect(
        identify(
          "https://leetcode.com/problems/two-sum/" + suffix,
          "1. Two Sum - LeetCode",
        ),
      ).toMatchObject({ slug: "two-sum", title: "Two Sum" });
    },
  );
  it("falls back to the slug for a stale tab title", () => {
    expect(
      identify("https://www.leetcode.com/problems/3sum/", "Two Sum - LeetCode")
        ?.title,
    ).toBe("3sum");
  });
  it.each([
    "bad",
    "https://leetcode.com/",
    "https://leetcode.com/problems/",
    "https://leetcode.com.evil.test/problems/a",
    "http://leetcode.com/problems/test/",
    "https://user@leetcode.com/problems/b",
    "https://leetcode.com/problems/a%2Fb",
    "javascript:alert(1)",
  ])("rejects %s", (url) => {
    expect(identify(url)).toBeUndefined();
  });
});

describe("NeetCode capture", () => {
  it("recognizes history links, keeps the display name and opens the canonical problem", () => {
    const p = identify(
      "https://neetcode.io/problems/two-integer-sum/history?submissionIndex=42",
      "Two Sum - NeetCode",
    )!;
    expect(p.slug).toBe("neetcode:two-integer-sum");
    expect(p.title).toBe("Two Sum");
    expect(problemUrl(p.slug)).toBe(
      "https://neetcode.io/problems/two-integer-sum",
    );
    expect(
      identify(
        "https://www.neetcode.io/problems/two-integer-sum?list=neetcode150",
      )?.slug,
    ).toBe(p.slug);
  });
  it.each([
    "https://neetcode.io/roadmap",
    "https://neetcode.io.evil.test/problems/test",
    "https://u@neetcode.io/problems/a",
    "https://neetcode.io/problems/a%2Fb",
    "http://neetcode.io/problems/a",
  ])("rejects %s", (url) => expect(identify(url)).toBeUndefined());
});
