import { expect, it } from "vitest";
import { slugSchema } from "../src/domain/model";
import { videoChoice, type VideoChoice } from "../src/domain/planning";
import { identify } from "../src/integration/platforms";
import { savedVideoId } from "../src/storage/plan";
import {
  neetcodeAliases,
  solutionVideos,
} from "../src/integration/video-index";
import { parseVideoId, videoFor, watchUrl } from "../src/integration/videos";

it("bundles valid destinations and links every alias to an indexed problem", () => {
  expect(solutionVideos.size).toBe(450);
  for (const [slug, id] of solutionVideos) {
    expect(slugSchema.parse(slug)).toBe(slug);
    expect(parseVideoId(videoFor(slug).href)).toBe(id);
  }
  for (const [alias, key] of neetcodeAliases) {
    expect(solutionVideos.has(key)).toBe(true);
    expect(videoFor("neetcode:" + alias)).toEqual(videoFor(key));
    expect(videoFor(alias).kind).toBe("search");
  }
});

it("opens a verified instructor video for the exact problem on either site", () => {
  for (const slug of [
    "two-sum",
    "neetcode:two-integer-sum",
    "neetcode:two-sum",
  ]) {
    for (const instructor of [
      "Greg Hogg",
      " greg   HOGG ",
      "@GregHogg",
      "greghogg",
    ]) {
      expect(videoFor(slug, undefined, { instructor })).toEqual({
        kind: "default",
        href: "https://www.youtube.com/watch?v=aRE7Nxb3Qfs",
      });
    }
    expect(videoFor(slug, undefined, { instructor: "@NeetCode" })).toEqual(
      videoFor(slug),
    );
  }
});

it("keeps search for similar instructors, other problems and unrelated slugs", () => {
  for (const [slug, instructor] of [
    ["two-sum", "Greg Hogg Clips"],
    ["two-sum", "@GregHogg2"],
    ["two-sum", "Greg"],
    ["two-sum", "constructor"],
    ["two-sum-ii-input-array-is-sorted", "Greg Hogg"],
    ["neetcode:two-integer-sum-ii", "@GregHogg"],
    ["two-integer-sum", "Greg Hogg"],
  ] as const) {
    const match = videoFor(slug, undefined, { instructor });
    expect(match.kind).toBe("search");
    expect(new URL(match.href).searchParams.get("search_query")).toMatch(
      "solution " + instructor,
    );
  }
});

it("encodes a user-selected instructor as part of a single search parameter", () => {
  const instructor = "  Léa  & 李 + #1  ";
  for (const slug of ["two-sum", "neetcode:two-integer-sum"]) {
    const result = videoFor(slug, undefined, { instructor });
    expect(result.kind).toBe("search");
    const url = new URL(result.href);
    expect(url.origin + url.pathname).toBe("https://www.youtube.com/results");
    expect([...url.searchParams]).toEqual([
      ["search_query", "LeetCode two sum solution Léa & 李 + #1"],
    ]);
  }
});

it("searches for the requested instructor or across all teachers", () => {
  const search = (slug: string, choice: VideoChoice) => {
    const video = videoFor(slug, undefined, choice);
    expect(video.kind).toBe("search");
    const url = new URL(video.href);
    expect(url.origin + url.pathname).toBe("https://www.youtube.com/results");
    return url.searchParams.get("search_query");
  };
  expect(search("new-exercise", "neetcode")).toBe(
    "LeetCode new exercise solution NeetCode",
  );
  expect(search("lru-cache", { instructor: "Greg Hogg" })).toBe(
    "LeetCode lru cache solution Greg Hogg",
  );
  expect(
    search("neetcode:duplicate-integer", { instructor: "take U forward" }),
  ).toBe("LeetCode contains duplicate solution take U forward");
  expect(search("neetcode:two-integer-sum", "all")).toBe(
    "LeetCode two sum solution",
  );
  expect(search("neetcode:new-exercise", "all")).toBe("new exercise solution");
});

it("uses saved links for teachers and bypasses them for general results", () => {
  const saved = "g_12345-ABC";
  for (const choice of [
    "neetcode",
    { instructor: "Greg Hogg" },
    { instructor: "take U forward" },
  ] as const) {
    expect(videoFor("two-sum", saved, choice)).toEqual({
      kind: "saved",
      href: watchUrl(saved),
    });
  }
  const all = videoFor("two-sum", saved, "all");
  expect(all).toEqual({
    kind: "search",
    href: "https://www.youtube.com/results?search_query=LeetCode+two+sum+solution",
  });
});

it("uses NeetCode for legacy and unexpected settings without leaking arbitrary text", () => {
  for (const value of [
    undefined,
    null,
    "__proto__",
    "constructor",
    "private note",
    { instructor: "" },
    { instructor: "  " },
    { instructor: 42 },
    { instructor: "a".repeat(81) },
    { instructor: "https://example.com/" },
    [],
  ]) {
    expect(videoChoice(value)).toBe("neetcode");
    expect(videoFor("two-sum", undefined, value as VideoChoice)).toEqual(
      videoFor("two-sum"),
    );
  }
});

it("matches the current problem by site and slug even on submission subpages", () => {
  const cases = [
    ["https://leetcode.com/problems/lru-cache/description/", "7ABFKPK2hD4"],
    ["https://leetcode.com/problems/two-sum/submissions/123/", "KLlXCFG5TnA"],
    [
      "https://neetcode.io/problems/two-integer-sum?list=practice",
      "KLlXCFG5TnA",
    ],
    ["https://neetcode.io/problems/merge-sorted-lists", "XIdigk956u0"],
  ] as const;
  for (const [url, id] of cases) {
    const problem = identify(url, "Unrelated title")!;
    expect(videoFor(problem.slug)).toEqual({
      kind: "default",
      href: watchUrl(id),
    });
  }
});

it("searches only by the public site and slug when no link is known", () => {
  const problem = identify(
    "https://neetcode.io/problems/new-challenge?secret=data",
    "Private title",
  )!;
  const result = videoFor(problem.slug);
  expect(result.kind).toBe("search");
  expect(result.href).toBe(
    "https://www.youtube.com/results?search_query=new+challenge+solution+NeetCode",
  );
  expect(videoFor("constructor").kind).toBe("search");
});

it("canonicalizes YouTube share links and drops tracking, playlist and time parameters", () => {
  const id = "g_12345-ABC";
  for (const link of [
    "https://youtu.be/" + id + "?si=source",
    "https://youtube.com/watch?list=playlist&v=" + id + "&t=30",
    "https://m.youtube.com/watch?v=" + id + "#timestamp",
    "https://www.youtube.com/shorts/" + id,
    "https://www.youtube.com/live/" + id,
    "https://www.youtube.com/embed/" + id,
  ]) {
    expect(parseVideoId(link)).toBe(id);
    expect(videoFor("two-sum", parseVideoId(link))).toEqual({
      kind: "saved",
      href: "https://www.youtube.com/watch?v=" + id,
    });
  }
});

it("rejects unsafe destinations and invalid IDs even in local settings", () => {
  for (const link of [
    "invalid",
    "javascript:alert(1)",
    "http://youtu.be/KLlXCFG5TnA",
    "https://www.youtube.com:8080/watch?v=KLlXCFG5TnA",
    "https://youtube.com.example.com/watch?v=KLlXCFG5TnA",
    "https://user@youtube.com/watch?v=KLlXCFG5TnA",
    "https://youtube.com/redirect?v=KLlXCFG5TnA",
    "https://www.youtube.com/watch?v=KLlXCFG5TnA&v=XIdigk956u0",
    "https://youtu.be/short",
    "https://youtu.be/KLlXCFG5TnA/extra",
    "https://www.youtube.com/watch?v=KLlXCFG5Tn%26",
  ]) {
    expect(parseVideoId(link)).toBeUndefined();
    expect(videoFor("two-sum", link)).toEqual(videoFor("two-sum"));
  }
});

it("keeps user video choices separate even for equivalent problems", () => {
  const plan = {
    order: {},
    unrated: [],
    videoIds: { "two-sum": "g_12345-ABC" },
  };
  const kind = (slug: string) => videoFor(slug, savedVideoId(plan, slug)).kind;
  expect(kind("two-sum")).toBe("saved");
  expect(kind("neetcode:two-sum")).toBe("default");
  expect(kind("neetcode:two-integer-sum")).toBe("default");
  expect(savedVideoId(plan, "constructor")).toBeUndefined();
});
