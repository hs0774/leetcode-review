import { html, render } from "lit-html";
import { localDay, plusDays } from "../domain/dates";
import { siteName } from "../domain/model";
import type { Unrated } from "../domain/planning";
import { older, parseSolves } from "../integration/past-solves";
import type { Library } from "../storage/database";
import { addUnrated, changePlan, loadPlan, planItems } from "../storage/plan";
import { dateText, message } from "./shared";

type Done = (text: string) => void;

export function importSolves(db: Library, done: Done) {
  const preview = document.createElement("div");
  const clear = () => preview.replaceChildren();

  async function read(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const alert = form.querySelector("[role=alert]")!;
    const source = form.querySelector("textarea")!;
    const file = form.querySelector<HTMLInputElement>("input[type=file]")!;
    const button = form.querySelector("button")!;
    const today = localDay();
    alert.textContent = "";
    clear();
    button.disabled = source.disabled = file.disabled = true;
    try {
      const chosen = file.files?.[0];
      if (chosen && chosen.size > 2_000_000)
        throw new Error("Choose a text file smaller than 2 MB.");
      const text = [source.value, chosen && await chosen.text()].join("\n");
      const known = new Set((await planItems(db, await loadPlan())).map(p => p.slug));
      const { items, duplicates, tracked, invalid } = parseSolves(text, today, known);
      const counts = `${tracked} already listed · ${duplicates} repeats · ${invalid} invalid lines`;
      if (!items.length) throw new Error(`No new problem links. ${counts}.`);
      if (items.length > 1000)
        throw new Error("Preview up to 1,000 new problems per batch.");
      const container = document.createElement("div");
      preview.append(container);
      const selected = new Set(items.map(p => p.slug));
      const overrides = new Map<string, string>();
      let old = today;
      let recent = plusDays(today, 7);
      const dates = () => items.map(item => ({
        ...item,
        nextReviewDate: overrides.get(item.slug) ??
          (older(item, today) ? old : recent),
      }));

      function choose(all: boolean) {
        if (all) items.forEach(p => selected.add(p.slug));
        else selected.clear();
        draw();
      }

      async function confirm(event: SubmitEvent) {
        event.preventDefault();
        const target = event.currentTarget as HTMLFormElement;
        const group = target.querySelector("fieldset")!;
        group.disabled = true;
        try {
          const selection = dates().filter(p => selected.has(p.slug));
          const count = await addUnrated(db, selection);
          done(`Added ${count} unrated · ${selection.length - count} already listed`);
        } catch (error) {
          target.querySelector("[role=alert]")!.textContent = message(error);
          group.disabled = false;
        }
      }

      function draw() {
        render(html`<form @submit=${confirm}><fieldset>
          <legend>${items.length} new problems</legend>
          <p>${counts}. Each item starts unrated. Edit provisional first-review
            dates below. Individual edits take priority over group defaults.</p>
          <div class="fields">
            <label>30+ days or undated<input type="date" required min=${today}
              .value=${old} @change=${(e: Event) => {
                old = (e.target as HTMLInputElement).value;
                draw();
              }}></label>
            <label>Last 30 days<input type="date" required min=${today}
              .value=${recent} @change=${(e: Event) => {
                recent = (e.target as HTMLInputElement).value;
                draw();
              }}></label>
          </div>
          <div class="actions">
            <button type="button" class="quiet" @click=${() => choose(true)}>Select all</button>
            <button type="button" class="quiet" @click=${() => choose(false)}>Clear selection</button>
          </div>
          <div class="candidates">
            ${dates().map(p => html`<div class="candidate">
              <label><input type="checkbox" .checked=${selected.has(p.slug)}
                @change=${(e: Event) => {
                  if ((e.target as HTMLInputElement).checked) selected.add(p.slug);
                  else selected.delete(p.slug);
                  draw();
                }}>
                <span>${p.title}
                  <small>${siteName(p.slug)} · ${p.solvedOn ?? "Date unknown"}</small>
                </span>
              </label>
              <input type="date" required min=${today} ?disabled=${!selected.has(p.slug)}
                aria-label=${`First review for ${siteName(p.slug)} ${p.title}`}
                .value=${p.nextReviewDate} @change=${(e: Event) => {
                  const value = (e.target as HTMLInputElement).value;
                  if (value) overrides.set(p.slug, value);
                  else overrides.delete(p.slug);
                  draw();
                }}>
            </div>`)}
          </div>
          <div role="alert"></div>
          <button class="primary wide" ?disabled=${!selected.size}>
            Add ${selected.size} unrated problems
          </button>
        </fieldset></form>`, container);
      }
      draw();
      container.scrollIntoView({block: "start"});
    } catch (error) {
      alert.textContent = message(error);
    } finally {
      button.disabled = source.disabled = file.disabled = false;
    }
  }

  return html`<section class="planning">
    <h2>Start with past solves</h2>
    <p>Paste one problem URL per line, optionally followed by its solve date
      (YYYY-MM-DD). Or choose a local Revisit solution archive README.
      Its dates reflect the latest archived solve.</p>
    <p>Nothing is connected or fetched. Use Backup → Export unrated plans
      to keep a separate copy of these provisional dates.</p>
    <form @submit=${read}>
      <label>Problem links<textarea rows="3" maxlength="500000" @input=${clear}
        placeholder="https://leetcode.com/problems/two-sum/ 2025-05-12"></textarea></label>
      <label>Archive README or list<input type="file" accept=".md,.txt" @change=${clear}></label>
      <div role="alert"></div>
      <button class="outline">Preview problems</button>
    </form>
    ${preview}
  </section>`;
}

export function editUnrated(item: Unrated, done: Done) {
  async function save(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const fields = new FormData(form);
    try {
      await changePlan(plan => {
        const draft = plan.unrated.find(p => p.slug === item.slug);
        if (!draft || draft.nextReviewDate !== item.nextReviewDate || draft.title !== item.title)
          throw new Error("This plan changed. Reopen it to edit.");
        draft.title = String(fields.get("title")).trim() || draft.title;
        const day = String(fields.get("date"));
        if (!/^\d{4}-\d\d-\d\d$/.test(day)) throw new Error("Choose a valid date.");
        draft.nextReviewDate = day;
      });
      done("First review updated");
    } catch (error) {
      form.querySelector("[role=alert]")!.textContent = message(error);
    }
  }
  return html`<form class="planning" @submit=${save}>
    <h2>Unrated problem</h2>
    <p>${siteName(item.slug)} · ${item.solvedOn ? dateText(item.solvedOn, true) : "Solve date unknown"}</p>
    <label>Title<input name="title" value=${item.title} maxlength="200" required></label>
    <label>First review<input name="date" type="date" required
      value=${item.nextReviewDate}></label>
    <div role="alert"></div>
    <button class="primary wide">Save plan</button>
  </form>`;
}
