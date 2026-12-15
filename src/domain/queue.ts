import type { Entry } from "./model";

export const views = ["Due today", "Upcoming", "Recent", "All"] as const;
export type View = (typeof views)[number];

export function queue(entries: Entry[], view: View, day: string) {
  const byTitle = (a: Entry, b: Entry) =>
    a.problem.title.localeCompare(b.problem.title);
  if (view === "All") return [...entries].sort(byTitle);
  if (view === "Recent")
    return [...entries].sort(
      (a, b) =>
        b.latest.reviewedAt.localeCompare(a.latest.reviewedAt) || byTitle(a, b),
    );
  return entries
    .filter(
      ({ problem }) => problem.nextReviewDate <= day === (view === "Due today"),
    )
    .sort(
      (a, b) =>
        a.problem.nextReviewDate.localeCompare(b.problem.nextReviewDate) ||
        byTitle(a, b),
    );
}
