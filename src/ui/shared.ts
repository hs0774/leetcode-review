import { html } from "lit-html";
import { localDay, plusDays, daysBetween } from "../domain/dates";
import type { Assessment } from "../domain/model";

const paths = {
  play: "M6 4 20 12 6 20Z",
  edit: "m15 5 4 4m-16 12 5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16z",
  topics: "M3 4h6v6H3z M15 14h6v6h-6z M6 10v5a2 2 0 0 0 2 2h7M12 5h9m-9 4h7",
  sync: "M20 11a8 8 0 0 0-14-5L3 9m0-5v5h5M4 13a8 8 0 0 0 14 5l3-3m0 5v-5h-5",
  plus: "M12 5v14M5 12h14",
  backup: "M4 5h16v5H4z M5 10v10h14V10 M10 14h4",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  upload: "M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5",
  calendar:
    "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2",
  history: "M3 4v6h6 M3 10a9 9 0 1 1 2 8 M12 7v5l3 2",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  arrow: "M6 18 18 6M7 6h11v11",
  next: "M4 12h16m-6-6 6 6-6 6",
  close: "M6 6l12 12M6 18 18 6",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  check: "m5 12 5 5L20 6",
  down: "m6 9 6 6 6-6",
  link: "M10 13a5 5 0 0 0 7 .2l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.2l-3 3a5 5 0 0 0 7 7l2-2",
};
export function icon(name: keyof typeof paths, size = 17) {
  return html`<svg
    width=${size}
    height=${size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.85"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d=${paths[name]}></path>
  </svg>`;
}

export const brand = html`<div class="brand">
  <img src="mark.svg" alt="" width="33" height="33" />Revisit
</div>`;
export const illustration = html`<svg
  aria-hidden="true"
  width="166"
  height="112"
  viewBox="0 0 166 112"
  class="drawing"
  fill="none"
  stroke="#245944"
  stroke-width="2.3"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <ellipse cx="83" cy="95" rx="58" ry="6" fill="#e8efe7" stroke="none" />
  <g transform="rotate(-12 73 50)">
    <rect x="39" y="17" width="71" height="67" rx="9" fill="#dcf0dc" />
    <path d="M41 31h67M49 24h1m6 0h1" />
  </g>
  <g transform="rotate(7 93 57)">
    <rect x="57" y="27" width="71" height="62" rx="9" fill="white" />
    <path d="M58 41h69M66 34h1m6 0h1M81 56l-9 8 9 8m22-16 9 8-9 8m-14 3 6-22" />
  </g>
  <circle cx="122" cy="79" r="16" fill="#c9fa91" />
  <path
    d="m115 79 5 5 9-10M18 54h10m-5-5v10M136 21h12m-6-6v12M32 76l-4 4M119 14l2-5"
  />
</svg>`;

export const labels = {
  EASY: "Easy",
  OKAY: "Okay",
  HARD: "Hard",
  BRUTAL: "Brutal",
  INDEPENDENT: "Independent",
  SMALL_HINT: "Small hint",
  SIGNIFICANT_HELP: "Significant help",
  SOLUTION: "Needed solution",
};

export function summary(a: Assessment) {
  return `${labels[a.userDifficulty]} · ${labels[a.assistance]}`;
}
export function dateText(day: string, year = false) {
  return new Date(day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(year || day.slice(0, 4) !== localDay().slice(0, 4)
      ? { year: "numeric" }
      : {}),
    timeZone: "UTC",
  });
}
export function dueText(day: string, today: string) {
  if (day === today) return "Due today";
  if (day < today) {
    const days = daysBetween(day, today);
    return `${days} day${days === 1 ? "" : "s"} overdue`;
  }
  return day === plusDays(today, 1) ? "Tomorrow" : dateText(day);
}
export function message(error: unknown) {
  if (error instanceof Error && error.name === "Error") return error.message;
  return "Could not update your local library. Check the data and available storage, then try again.";
}
export function problemLink(title: string, url: string) {
  return html`<a
    class="title-link"
    href=${url}
    target="_blank"
    rel="noopener noreferrer"
    >${title} ${icon("arrow", 15)}</a
  >`;
}
