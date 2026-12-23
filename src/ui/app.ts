import { html, render, nothing, type TemplateResult } from "lit-html";
import { localDay } from "../domain/dates";
import {
  siteName,
  type Entry,
  type ProblemDetails,
  type Problem,
} from "../domain/model";
import { queue, views, type View } from "../domain/queue";
import { openLibrary } from "../storage/database";
import { problemUrl } from "../integration/platforms";
import { assessment, manual } from "./assessment";
import { backupPanel } from "./backup";
import { syncPanel } from "./sync";
import { historyPanel } from "./history";
import {
  brand,
  icon,
  dateText,
  dueText,
  illustration,
  message,
  problemLink,
  summary,
} from "./shared";
import "./styles.css";

const app = document.querySelector<HTMLElement>("#app")!;
const dialog = document.querySelector("dialog")!;
const status = document.querySelector("#status")!;
const channel = new BroadcastChannel("revisit-library");
let timer: number;
function notify(text: string) {
  window.clearTimeout(timer);
  status.textContent = text;
  timer = window.setTimeout(() => {
    status.textContent = "";
  }, 3500);
}

export async function start(popup: boolean, detected?: ProblemDetails) {
  try {
    const db = await openLibrary();
    let entries: Entry[] = await db.list();
    let filter = "All sites";
    let view: View = "Due today";
    let day = localDay();
    let screen: TemplateResult | undefined;
    const dashboardLink = html`<a
      class="quiet"
      href="dashboard.html"
      target="_blank"
      rel="noopener"
      >${icon("grid", 16)} Dashboard</a
    >`;
    const add = () => panel("Add problem", manual(review));

    function close() {
      if (dialog.open) dialog.close();
      render(nothing, dialog);
      screen = undefined;
      draw();
    }
    function panel(title: string, body: TemplateResult) {
      status.textContent = "";
      const content = html`<section class="panel">
        <div class="panel-head">
          <h1>${title}</h1>
          <button class="quiet square" aria-label="Close" @click=${close}>
            ${icon("close", 20)}
          </button>
        </div>
        ${body}
      </section>`;
      if (popup) {
        screen = content;
        draw();
        window.scrollTo(0, 0);
      } else {
        render(content, dialog);
        dialog.setAttribute("aria-label", title);
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
      }
    }
    async function refresh() {
      try {
        entries = await db.list();
        day = localDay();
        draw();
      } catch (error) {
        notify(message(error));
      }
    }
    async function saved(text: string) {
      channel.postMessage("updated");
      close();
      await refresh();
      notify(text);
    }
    function review(details: ProblemDetails) {
      const previous = entries.find(
        (e) => e.problem.slug === details.slug,
      )?.problem;
      panel(
        previous ? "Record review" : "Add to review",
        assessment(db, details, previous, saved),
      );
    }
    async function history(problem: Problem) {
      try {
        panel(
          "Review history",
          historyPanel(problem, await db.history(problem.slug), () =>
            review(problem),
          ),
        );
      } catch (error) {
        notify(message(error));
      }
    }
    async function snooze(problem: Problem) {
      try {
        await db.snooze(problem);
        await saved("Snoozed until tomorrow");
      } catch (error) {
        notify(message(error));
        await refresh();
      }
    }

    function row({ problem: p, latest }: Entry) {
      const due = p.nextReviewDate <= day;
      const isRecent = view === "Recent";
      return html`<li class="row">
        <div class="item">
          ${problemLink(p.title, problemUrl(p.slug))}
          <div class="meta">
            <span class="site">${siteName(p.slug)}</span>
            <span
              class=${!isRecent && p.nextReviewDate < day ? "overdue" : "date"}
            >
              ${isRecent ? "Reviewed " + dateText(latest.reviewedOn) : dueText(p.nextReviewDate, day)}
            </span>
            <span class="last" aria-label="Last assessment"
              >${summary(latest)}</span
            >
          </div>
        </div>
        <div class="actions">
          <button
            class="quiet history-button"
            aria-label=${`History for ${p.title}`}
            title="Review history"
            @click=${() => history(p)}
          >
            ${icon("history", 18)}<span>History</span>
          </button>
          ${due ? html`<button class="quiet" title="Snooze until tomorrow" @click=${() => snooze(p)}>${icon("clock", 16)}Not today</button>` : nothing}
          <button class="review" @click=${() => review(p)}>
            Record review ${icon("next", 16)}
          </button>
        </div>
      </li>`;
    }
    function empty(entries: Entry[]) {
      const next = queue(entries, "Upcoming", day)[0];
      if (!entries.length)
        return html`<div class="empty">
          ${illustration}
          <h2>Add your first problem</h2>
          <p>
            Open Revisit on a LeetCode or NeetCode problem or paste a link here.
            Rate your attempt to schedule a review.
          </p>
          <button class="primary" @click=${add}>
            ${icon("link")} Paste problem URL
          </button>
        </div>`;
      return html`<div class="empty">
        ${illustration}
        <h2>${next ? "All caught up" : "No upcoming reviews"}</h2>
        ${
          next
            ? html`<p>
                  Your next review is ${dateText(next.problem.nextReviewDate)}.
                </p>
                ${popup ? dashboardLink : html`<button class="outline" @click=${() => switchView("Upcoming")}>See upcoming ${icon("next")}</button>`}`
            : html`<p>Your tracked problems are due now.</p>
                <button class="outline" @click=${() => switchView("Due today")}>
                  See due today
                </button>`
        }
      </div>`;
    }
    function switchView(next: View) {
      view = next;
      draw();
    }
    function draw() {
      const sites = new Set(entries.map((e) => siteName(e.problem.slug)));
      if (sites.size < 2) filter = "All sites";
      const selected =
        filter === "All sites"
          ? entries
          : entries.filter((e) => siteName(e.problem.slug) === filter);
      const items = queue(selected, view, day);
      const count = queue(selected, "Due today", day).length;
      const siteFilter =
        sites.size > 1
          ? html`<select
              class="site-filter"
              aria-label="Filter by site"
              @change=${(event: Event) => {
                filter = (event.currentTarget as HTMLSelectElement).value;
                draw();
              }}
            >
              ${["All sites", "LeetCode", "NeetCode"].map((s) => html`<option ?selected=${s === filter}>${s}</option>`)}
            </select>`
          : nothing;
      const addButton = html`<button
        class=${popup ? "quiet" : "primary"}
        @click=${add}
      >
        ${icon("plus", 18)}Add problem
      </button>`;
      const toolbar = html`<header>
        <div class="wrap">
          ${brand}
          ${
            popup
              ? dashboardLink
              : html`<div class="actions">
                  <button
                    class="quiet sync-open"
                    aria-label="GitHub sync"
                    title="GitHub sync"
                    @click=${() => panel("GitHub sync", syncPanel())}
                  >
                    ${icon("sync", 18)}<span>GitHub sync</span>
                  </button>
                  <button
                    class="quiet"
                    @click=${() => panel("Backup & restore", backupPanel(db, saved, close))}
                  >
                    ${icon("backup", 18)} Backup
                  </button>
                  ${addButton}
                </div>`
          }
        </div>
      </header>`;
      render(
        html`${toolbar}
        ${
          screen ??
          html`<main class="wrap">
            <div class="heading">
              <h1>
                ${popup ? "Due today" : "Review queue"}${popup ? html`<span class="count">${count}</span>` : nothing}
              </h1>
              ${popup ? addButton : html`<div class="today">${icon("calendar")}${new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</div>`}
            </div>
            ${
              popup
                ? siteFilter
                : html`<nav aria-label="Review views">
                    ${views.map((v) => html`<button aria-pressed=${v === view} @click=${() => switchView(v)}>${v}${v === "Due today" ? html`<span class="count">${count}</span>` : nothing}</button>`)}
                    ${siteFilter}
                  </nav>`
            }
            ${
              items.length
                ? html`<ul class="queue">
                    ${items.map(row)}
                  </ul>`
                : empty(selected)
            }
          </main>`
        }`,
        app,
      );
    }

    dialog.addEventListener("cancel", () => {
      render(nothing, dialog);
    });
    channel.onmessage = refresh;
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) void refresh();
    });
    window.setInterval(() => {
      if (day !== localDay()) void refresh();
    }, 15000);
    if (detected) review(detected);
    else draw();
  } catch (error) {
    render(
      html`<p role="alert">${message(error)} Reopen Revisit to try again.</p>`,
      app,
    );
  }
}
