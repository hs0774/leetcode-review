/// <reference types="chrome" />

import { siteName, slugSchema, type ProblemDetails } from "../domain/model";

export function problemUrl(slug: string) {
  if (siteName(slug) === "NeetCode")
    return `https://neetcode.io/problems/${slug.slice("neetcode:".length)}`;
  return `https://leetcode.com/problems/${slug}/`;
}

export function identify(
  input: string,
  tabTitle = "",
): ProblemDetails | undefined {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return;
  }
  const neet = ["https://neetcode.io", "https://www.neetcode.io"].includes(
    url.origin,
  );
  if (
    (!neet &&
      !["https://leetcode.com", "https://www.leetcode.com"].includes(
        url.origin,
      )) ||
    url.username ||
    url.password ||
    url.protocol !== "https:"
  )
    return;
  const [, section, slug] = url.pathname.split("/");
  if (section !== "problems" || !slug || !slugSchema.safeParse(slug).success)
    return;
  const name = tabTitle
    .replace(/\s*[-–|]\s*(LeetCode|NeetCode)\s*$/i, "")
    .replace(/^\d+\.\s*/, "")
    .trim();
  const fallback = slug
    .split("-")
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ");
  // Reject generic or stale titles during same-tab LeetCode navigation.
  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  // NeetCode display names may differ from the URL (e.g. Two Sum).
  const usableName = neet
    ? !/^(neetcode.*|practice|problems|loading[.]*|history)$/i.test(name)
    : normalize(name) === normalize(slug);
  const title = name && name.length <= 200 && usableName ? name : fallback;
  return {
    slug: neet ? "neetcode:" + slug : slug,
    title,
    leetcodeDifficulty: null,
    primaryPattern: "",
  };
}

export async function invokedProblem() {
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    return tab?.url ? identify(tab.url, tab.title) : undefined;
  } catch {
    // A restricted tab still allows opening the queue and pasting a URL.
    return undefined;
  }
}
