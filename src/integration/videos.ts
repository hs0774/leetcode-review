import { siteName } from "../domain/model";
import { neetcodeAliases, solutionVideos } from "./video-index";

function validId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{11}$/.test(value);
}

// Keep only the video ID. Never navigate to a pasted or stored URL.
export function parseVideoId(input: string) {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password)
    return;
  const { hostname, pathname, searchParams } = url;
  let id;
  if (hostname === "youtu.be") {
    id = pathname.slice(1);
  } else if (
    ["www.youtube.com", "youtube.com", "m.youtube.com"].includes(hostname)
  ) {
    if (pathname === "/watch" && searchParams.getAll("v").length === 1)
      id = searchParams.get("v");
    else id = /^\/(?:shorts|live|embed)\/([^/]+)$/.exec(pathname)?.[1];
  }
  return validId(id) ? id : undefined;
}

export function watchUrl(id: string) {
  if (!validId(id)) throw new Error("Invalid YouTube video ID.");
  return "https://www.youtube.com/watch?v=" + id;
}

export function videoFor(slug: string, savedId?: string) {
  const site = siteName(slug);
  const name = slug.replace(/^neetcode:/, "");
  const key = site === "NeetCode" ? (neetcodeAliases.get(name) ?? name) : name;
  if (validId(savedId))
    return { kind: "saved", href: watchUrl(savedId) } as const;
  const id = solutionVideos.get(key);
  if (id) return { kind: "default", href: watchUrl(id) } as const;

  // Use only the public URL slug. Edited titles and notes may be private.
  const url = new URL("https://www.youtube.com/results");
  url.searchParams.set(
    "search_query",
    site + " " + name.replaceAll("-", " ") + " solution",
  );
  return { kind: "search", href: url.href } as const;
}
