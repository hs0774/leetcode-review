import { html, render, nothing, type TemplateResult } from "lit-html";
import { localDay } from "../domain/dates";
import {
  siteName,
  type Entry,
  type ProblemDetails,
  type Problem,
} from "../domain/model";
import { queue, views, type QueueEntry, type View } from "../domain/queue";
import { pending } from "../domain/planning";
import { topicFor } from "../domain/topics";
import { hints, labelEditor, topicPicker } from "./topics";
import { changePlan, loadPlan, planKey } from "../storage/plan";
import { arrange, resume, reviewOptions, sequence } from "./planner";
import { editUnrated, importSolves } from "./import-solves";
import { openLibrary } from "../storage/database";
import { problemUrl } from "../integration/platforms";
import { assessment, manual } from "./assessment";
import { videoEditor, videoHelp } from "./video";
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
  labels,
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
    let plan = await loadPlan();
    let filter = "All sites";
    let topic: string | undefined;
    let view: View = "Due today";
    let day = localDay();
    let screen: (() => TemplateResult) | undefined;
    let redrawDialog: (() => void) | undefined;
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
      redrawDialog = undefined;
      draw();
    }
    function panel(title: string, body: TemplateResult | (() => TemplateResult)) {
      status.textContent = "";
      const content = () => html`<section class="panel">
        <div class="panel-head">
          <h1>${title}</h1>
          <button class="quiet square" aria-label="Close" @click=${close}>
            ${icon("close", 20)}
          </button>
        </div>
        ${typeof body === "function" ? body() : body}
      </section>`;
      if (popup) {
        screen = content;
        draw();
        window.scrollTo(0, 0);
      } else {
        redrawDialog = typeof body === "function" ? () => render(content(), dialog) : undefined;
        render(content(), dialog);
        dialog.setAttribute("aria-label", title);
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
      }
    }
    async function refresh() {
      try {
        [entries, plan] = await Promise.all([db.list(), loadPlan()]);
        day = localDay();
        draw();
        if (dialog.open) redrawDialog?.();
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
      const draft = plan.unrated.find(p => p.slug === details.slug);
      panel(
        previous ? "Record review" : "Add to review",
        () => assessment(db, draft ?? details, previous, async text => {
          // The standard assessment is already committed. Never retry that
          // write if cleanup fails. A tracked problem always hides its draft.
          if (draft) {
            try {
              await changePlan(current => {
                current.unrated = current.unrated.filter(p => p.slug !== draft.slug);
              });
            } catch {
              text = "Assessment saved. Unrated list cleanup failed.";
            }
          }
          await saved(text);
        }, plan),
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

    function row({ problem: p, latest }: QueueEntry) {
      const due = p.nextReviewDate <= day;
      const isRecent = view === "Recent";
      return html`<li class="row">
        <div class="item">
          ${problemLink(p.title, problemUrl(p.slug))}
          ${popup ? nothing : html`<button class="quiet edit-labels"
            aria-label=${"Edit labels for " + p.title} title="Edit topic and problem difficulty"
            @click=${() => panel("Edit labels", labelEditor(db, p, saved))}>${icon("edit", 15)}</button>`}
          <div class="meta">
            <span class="site">${siteName(p.slug)}</span>
            ${hints(p, plan)}
            <span
              class=${!isRecent && p.nextReviewDate < day ? "overdue" : "date"}
            >
              ${isRecent && latest ? "Reviewed " + dateText(latest.reviewedOn) : dueText(p.nextReviewDate, day)}
            </span>
            <span class="last" aria-label="Last assessment"
              >${latest ? (isRecent ? summary(latest) : labels[latest.assistance]) : "Unrated · Provisional date"}</span
            >
            <span class="video-tools">
              ${videoHelp(p.slug, plan)}
              ${popup ? nothing : html`<button class="quiet set-video"
                aria-label=${"Set video for " + p.title} title="Choose a YouTube video"
                @click=${() => panel("Choose a video", videoEditor(p, plan, saved))}>${icon("link", 14)}</button>`}
            </span>
          </div>
        </div>
        <div class="actions">
          ${"lastObservationId" in p ? html`<button
            class="quiet history-button"
            aria-label=${`History for ${p.title}`}
            title="Review history"
            @click=${() => history(p)}
          >
            ${icon("history", 18)}<span>History</span>
          </button>
          ${due ? html`<button class="quiet" title="Snooze until tomorrow" @click=${() => snooze(p)}>${icon("clock", 16)}Not today</button>` : nothing}
          ` : html`<button class="quiet"
            @click=${() => panel("Edit plan", editUnrated(p, saved))}>Edit plan</button>`}
          <button class="review" @click=${() => review(p)}>
            Record review ${icon("next", 16)}
          </button>
        </div>
      </li>`;
    }
    function empty(entries: QueueEntry[]) {
      if (topic && !entries.length)
        return html`<div class="empty"><h2>No matching problems</h2>
          <button class="outline" @click=${() => { topic = undefined; draw(); }}>All topics</button>
        </div>`;
      if (view === "Recent" && entries.length)
        return html`<div class="empty"><h2>No assessments yet</h2>
          <p>Unrated problems will appear here once you rate an attempt.</p></div>`;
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
    async function options() {
      try {
        panel("Review options", await reviewOptions(plan, saved));
      } catch (error) {
        notify(message(error));
      }
    }
    function draw() {
      const drafts = pending(plan, entries.map(e => e.problem));
      const rows: QueueEntry[] = [...entries, ...drafts.map(problem => ({problem, latest: null}))];
      const problems = rows.map(e => e.problem);
      const sites = new Set(problems.map(p => siteName(p.slug)));
      if (sites.size < 2) filter = "All sites";
      const bySite =
        filter === "All sites"
          ? rows
          : rows.filter((e) => siteName(e.problem.slug) === filter);
      const selected = topic ? bySite.filter(e => topicFor(e.problem) === topic) : bySite;
      const items = queue(selected, view, day, plan.order);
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
      const run = plan.session;
      const active = detected && problems.find(p => p.slug === detected.slug);
      render(
        html`${toolbar}
        ${popup && active && plan.daily && run && run.day === day
          ? sequence(db, run, active, problems, saved) : nothing}
        ${
          screen?.() ??
          html`<main class="wrap">
            <div class="heading">
              <h1>
                ${popup ? "Due today" : "Review queue"}${popup ? html`<span class="count">${count}</span>` : nothing}
              </h1>
              ${popup ? addButton : html`<div class="today">${icon("calendar")}${new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</div>`}
            </div>
            ${popup ? nothing : html`<div class="review-tools">
              <button class="quiet" @click=${options}>${icon("clock")} Review options</button>
              <button class=${topic ? "quiet topic-filter active" : "quiet topic-filter"} @click=${() => panel("Topics",
                topicPicker(bySite.map(e => e.problem), day, topic, choice => {
                  topic = choice;
                  close();
                }))}>${icon("topics")} ${topic ?? "Topics"}</button>
              ${topic ? html`<button class="quiet square" aria-label="Clear topic filter"
                @click=${() => { topic = undefined; draw(); }}>${icon("close", 16)}</button>` : nothing}
              <button class="quiet" @click=${() => panel("Arrange", arrange(problems, plan, day, saved))}>
                ${icon("grid")} Review order
              </button>
              <button class="quiet" @click=${() => panel("Import", importSolves(db, saved))}>
                ${icon("upload")} Import past solves
              </button>
            </div>${resume(plan, problems, day)}`}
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
        }
        <footer class="product-credit">
          <a
            href="https://www.ordinaryinfinity.com/"
            target="_blank"
            rel="noopener noreferrer"
            aria-description="Opens in a new tab"
          >
            <img src="ordinary-infinity.svg" width="24" height="16" alt="" />
            <span>By <strong>Ordinary Infinity</strong></span>
          </a>
        </footer>`,
        app,
      );
    }

    dialog.addEventListener("cancel", () => {
      redrawDialog = undefined;
      render(nothing, dialog);
    });
    channel.onmessage = refresh;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes[planKey]) void refresh();
    });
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
