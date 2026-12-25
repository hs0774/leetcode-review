import { z } from "zod";
import { daysBetween } from "../domain/dates";
import type { Unrated } from "../domain/planning";
import { identify } from "./platforms";

export type Candidate = Omit<Unrated, "nextReviewDate">;

export function older(item: Candidate, today: string) {
  return !item.solvedOn || daysBetween(item.solvedOn, today) >= 30;
}

// Only explicit problem links. The optional archive README contains a latest
// archived date in column three. Ignore code, account details and other links.
export function parseSolves(text: string, today: string, known: Set<string>) {
  const unique = new Map<string, Candidate>();
  let duplicates = 0, tracked = 0, invalid = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const md = /^\| \[([^\]]+)\]\((https:\/\/[^)]+)\) \| \[\d+\]\(solutions\/[^)]+\) \| \[(\d{4}-\d\d-\d\d) · /.exec(line);
    const plain = /^(https:\/\/[^\s,]+)(?:[,\s]+(\d{4}-\d\d-\d\d))?$/.exec(line);
    if (!md && !plain) {
      if (!line.startsWith("|") && !line.startsWith("#") && !line.startsWith("**")) invalid++;
      continue;
    }
    const date = md?.[3] ?? plain?.[2] ?? null;
    const problem = identify(md?.[2] ?? plain?.[1] ?? "", md?.[1]);
    if (!problem || (date && (!z.iso.date().safeParse(date).success || date > today))) {
      invalid++;
      continue;
    }
    if (known.has(problem.slug)) {
      tracked++;
      continue;
    }
    const previous = unique.get(problem.slug);
    if (previous) {
      duplicates++;
      if ((previous.solvedOn ?? "") >= (date ?? "")) continue;
    }
    unique.set(problem.slug, { ...problem, solvedOn: date });
  }
  return { items: [...unique.values()], duplicates, tracked, invalid };
}
