import { localDay } from "./dates";
import type { Problem, ProblemDetails } from "./model";

export type Unrated = ProblemDetails & {
  solvedOn: string | null;
  nextReviewDate: string;
};
export type Item = Problem | Unrated;
export type Daily = { time: string; count: number; weekdays: boolean };
export type Session = { day: string; slugs: string[]; index: number };

export type VideoChoice = "neetcode" | "all" | { instructor: string };

export function instructorName(value: unknown) {
  if (typeof value !== "string") return;
  const name = value.trim().replace(/\s+/gu, " ");
  if (name.length > 80 || !/[\p{L}\p{N}]/u.test(name) || /:\/\//.test(name)) return;
  return name;
}

// Unknown preferences from storage must never become search terms.
export function videoChoice(value: unknown): VideoChoice {
  if (value === "all") return value;
  if (value && typeof value === "object" && "instructor" in value) {
    const instructor = instructorName(value.instructor);
    if (instructor) return { instructor };
  }
  return "neetcode";
}

export type Plan = {
  showTopic?: boolean;
  showDifficulty?: boolean;
  videoChoice?: VideoChoice;
  videoIds?: Record<string, string>;
  daily?: Daily;
  session?: Session;
  lastOpened?: string;
  order: Record<string, string[]>;
  unrated: Unrated[];
};

// A real record always wins, even if a popup closed before cleaning up its draft.
export function pending(plan: Plan, problems: Problem[]) {
  const tracked = new Set(problems.map((p) => p.slug));
  return plan.unrated.filter((p) => !tracked.has(p.slug));
}

export function priorityOrder(priority: string[] = []) {
  const ranks = new Map(priority.map((slug, i) => [slug, i]));
  const rank = (p: Item) => ranks.get(p.slug) ?? priority.length;
  return (a: Item, b: Item) =>
    rank(a) - rank(b) ||
    a.nextReviewDate.localeCompare(b.nextReviewDate) ||
    a.title.localeCompare(b.title) ||
    a.slug.localeCompare(b.slug);
}

// Future slides preview that date alone. Only today includes overdue work.
export function slides(items: Item[], plan: Plan, day: string, today: string) {
  return items.filter((p) =>
    day === today ? p.nextReviewDate <= today : p.nextReviewDate === day
  ).sort(priorityOrder(plan.order[day]));
}

export function selectDaily(items: Item[], plan: Plan, day: string) {
  if (!plan.daily) return [];
  return slides(items, plan, day, day)
    .slice(0, plan.daily.count)
    .map(item => item.slug);
}

// Never rewind or refill the original batch. Resume is a read-only view of
// the first remaining due item. On its own tab a saved item still offers Next.
export function sessionIndex(session: Session, items: Item[], openSlug?: string) {
  const due = new Set(items.filter(p => p.nextReviewDate <= session.day).map(p => p.slug));
  let index = session.index;
  while (index < session.slugs.length) {
    const slug = session.slugs[index]!;
    if (due.has(slug) || slug === openSlug) break;
    index++;
  }
  return index;
}

export function nextIndex(session: Session, items: Item[]) {
  if (session.index >= session.slugs.length) return session.slugs.length;
  return sessionIndex({ ...session, index: session.index + 1 }, items);
}

export function runTime(daily: Daily, from: Date, offset = 0) {
  const date = new Date(from);
  date.setDate(date.getDate() + offset);
  date.setHours(Number(daily.time.slice(0, 2)), Number(daily.time.slice(3)), 0, 0);
  return date;
}

function allowed(daily: Daily, day: Date) {
  return !daily.weekdays || (day.getDay() !== 0 && day.getDay() !== 6);
}

// Construct the next local wall-clock time, including across DST changes.
export function nextRun(daily: Daily, now: Date) {
  for (let i = 0; i <= 7; i++) {
    const at = runTime(daily, now, i);
    if (at > now && allowed(daily, at)) return at.getTime();
  }
  throw new Error("Invalid daily review time.");
}

export function canOpen(plan: Plan, scheduled: number, now: Date) {
  if (!plan.daily || plan.lastOpened === localDay(now) || !allowed(plan.daily, now))
    return false;
  const target = runTime(plan.daily, now).getTime();
  // Ignore a stale timer after a settings change or a long sleep.
  return scheduled === target && now.getTime() >= target &&
    now.getTime() - target < 15 * 60_000;
}
