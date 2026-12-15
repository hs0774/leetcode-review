// Persist the day as experienced at entry. Do calendar arithmetic independently
// of clock time, the current UTC offset and 23/25-hour daylight saving days.
export function localDay(now = new Date()): string {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");
}

const dayMs = 86400000;
export function daysBetween(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / dayMs;
}

export function plusDays(day: string, count: number) {
  return new Date(Date.parse(day) + count * dayMs).toISOString().slice(0, 10);
}
