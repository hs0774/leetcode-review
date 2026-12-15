import { daysBetween, plusDays } from "./dates";
import { assistance, type Assessment, type Problem } from "./model";

type Rating = Pick<Assessment, "userDifficulty" | "assistance">;
type Prior = Pick<
  Problem,
  "intervalDays" | "independentStreak" | "lastReviewedOn"
>;

// Independent, small hint, significant help, needed solution.
const initial = {
  EASY: [60, 14, 3, 1],
  OKAY: [21, 7, 2, 1],
  HARD: [7, 4, 2, 1],
  BRUTAL: [3, 2, 1, 1],
} as const;

export function schedule(
  previous: Prior | undefined,
  rating: Rating,
  today: string,
) {
  const { userDifficulty: difficulty, assistance: help } = rating;
  const firstInterval = initial[difficulty][assistance.indexOf(help)]!;
  const manageable = difficulty === "EASY" || difficulty === "OKAY";
  const strong = manageable && help === "INDEPENDENT";
  const developing =
    (difficulty === "HARD" && help === "INDEPENDENT") ||
    (manageable && help === "SMALL_HINT");
  let independentStreak = strong ? (previous?.independentStreak ?? 0) + 1 : 0;
  let intervalDays: number = firstInterval;

  if (previous) {
    const elapsed = daysBetween(previous.lastReviewedOn, today);
    const basis = Math.min(previous.intervalDays, elapsed);
    if (elapsed <= 0) {
      // Another attempt today can reveal weakness but cannot earn growth.
      independentStreak = strong ? previous.independentStreak : 0;
      intervalDays = strong
        ? previous.intervalDays
        : Math.min(previous.intervalDays, developing ? 21 : firstInterval);
    } else if (strong) {
      const factor =
        (difficulty === "EASY" ? 2.5 : 2) + (independentStreak >= 2 ? 0.5 : 0);
      intervalDays = Math.min(180, Math.ceil(basis * factor));
    } else if (developing) {
      intervalDays = Math.min(
        21,
        Math.max(basis + 1, Math.ceil((basis * 13) / 10)),
      );
    }
    // A struggling review returns to its initial matrix entry.
  }
  return {
    intervalDays,
    independentStreak,
    nextReviewDate: plusDays(today, intervalDays),
  };
}
