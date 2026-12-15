/// <reference types="chrome" />

import { slugSchema, type ProblemDetails } from "../domain/model";

export function problemUrl(slug: string) {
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
  if (
    !["https://leetcode.com", "https://www.leetcode.com"].includes(
      url.origin,
    ) ||
    url.username ||
    url.password ||
    url.protocol !== "https:"
  )
    return;
  const [, section, slug] = url.pathname.split("/");
  if (section !== "problems" || !slug || !slugSchema.safeParse(slug).success)
    return;
  const name = tabTitle
    .replace(/\s*[-–|]\s*LeetCode\s*$/i, "")
    .replace(/^\d+\.\s*/, "")
    .trim();
  const fallback = slug
    .split("-")
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ");
  // Reject generic or stale titles during same-tab LeetCode navigation.
  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const title =
    name && name.length <= 200 && normalize(name) === normalize(slug)
      ? name
      : fallback;
  return { slug, title, leetcodeDifficulty: null, primaryPattern: "" };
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
