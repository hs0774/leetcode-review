import type { Entry } from "./model";
import { priorityOrder, type Unrated } from "./planning";

export const views = ["Due today", "Upcoming", "Recent", "All"] as const;
export type View = (typeof views)[number];
export type QueueEntry = Entry | { problem: Unrated; latest: null };

export function queue<T extends QueueEntry>(
  entries: T[], view: View, day: string,
  order: Record<string, string[]> = {},
): T[] {
  const byTitle = (a: T, b: T) => a.problem.title.localeCompare(b.problem.title);
  if (view === "All") return [...entries].sort(byTitle);
  if (view === "Recent")
    return entries.filter(e => e.latest).sort((a, b) =>
      b.latest!.reviewedAt.localeCompare(a.latest!.reviewedAt) || byTitle(a, b),
    );
  const groups = new Map<string, T[]>();
  for (const entry of entries) {
    const due = entry.problem.nextReviewDate <= day;
    if (due !== (view === "Due today")) continue;
    const date = due ? day : entry.problem.nextReviewDate;
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date)!.push(entry);
  }
  return [...groups.keys()].sort().flatMap(date => {
    const compare = priorityOrder(order[date]);
    return groups.get(date)!.sort((a, b) => compare(a.problem, b.problem));
  });
}
