import { expect, it } from "vitest";
import { slugSchema } from "../src/domain/model";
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
    "https://www.youtube.com/results?search_query=NeetCode+new+challenge+solution",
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
