import { html, nothing } from "lit-html";
import { localDay } from "../domain/dates";
import {
  siteName,
  assistance,
  difficulties,
  assessmentSchema,
  detailsSchema,
  type ProblemDetails,
  type Problem,
} from "../domain/model";
import { schedule } from "../domain/scheduler";
import { identify } from "../integration/platforms";
import { dateText, icon, labels, message } from "./shared";
import type { Library } from "../storage/database";
import { withCurrentDraft } from "../storage/plan";
import type { Plan } from "../domain/planning";
import { hints, labelFields, readLabels } from "./topics";
import { videoHelp } from "./video";

export function manual(open: (details: ProblemDetails) => void) {
  function submit(e: SubmitEvent) {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const field = form.querySelector("input")!;
    const details = identify(field.value.trim());
    if (!details) {
      field.setCustomValidity("Paste a LeetCode or NeetCode problem link.");
      field.reportValidity();
      return;
    }
    open(details);
  }
  return html`<form class="manual" @submit=${submit}>
    <label
      >LeetCode or NeetCode problem URL
      <input
        aria-label="LeetCode or NeetCode problem URL"
        autofocus
        type="url"
        required
        placeholder="https://leetcode.com/problems/two-sum/"
        @input=${(e: Event) => (e.target as HTMLInputElement).setCustomValidity("")}
      />
    </label>
    <p>Paste a link to add a first solve or review a tracked problem.</p>
    <button class="primary wide">Continue ${icon("next")}</button>
  </form>`;
}

function options(
  name: "userDifficulty" | "assistance",
  legend: string,
  values: readonly (keyof typeof labels)[],
) {
  return html`<fieldset class=${name}>
    <legend>${legend}</legend>
    <div class="choices">
      ${values.map(
        (value) =>
          html`<label
            ><input type="radio" name=${name} value=${value} required />
            <span
              >${name === "userDifficulty" ? html`<i class=${value}></i>` : nothing}${labels[value]}</span
            ></label
          >`,
      )}
    </div>
  </fieldset>`;
}

export function assessment(
  db: Library,
  details: ProblemDetails,
  previous: Problem | undefined,
  done: (text: string) => void,
  plan: Plan,
) {
  const current = previous ?? details;
  function preview(e: Event) {
    const form = e.currentTarget as HTMLFormElement;
    const fields = new FormData(form);
    const result = assessmentSchema.safeParse({
      userDifficulty: fields.get("userDifficulty"),
      assistance: fields.get("assistance"),
      note: "",
    });
    if (!result.success) return;
    const next = schedule(previous, result.data, localDay());
    form.querySelector("output")!.textContent =
      `Next review · ${dateText(next.nextReviewDate)} (${next.intervalDays}${next.intervalDays === 1 ? " day" : " days"})`;
    form.querySelector('button[type="submit"]')!.removeAttribute("disabled");
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const button = form.querySelector<HTMLButtonElement>(
      'button[type="submit"]',
    )!;
    if (button.disabled) return;
    button.disabled = true;
    const fields = new FormData(form);
    try {
      const problem = detailsSchema.parse({
        slug: current.slug,
        title: String(fields.get("title")).trim() || current.title,
        ...readLabels(fields),
      });
      const rating = assessmentSchema.parse({
        userDifficulty: fields.get("userDifficulty"),
        assistance: fields.get("assistance"),
        note: String(fields.get("note")).trim(),
      });
      const saved = previous
        ? await db.record(problem, rating, previous.lastObservationId, new Date(), previous)
        : await withCurrentDraft(current, () => db.record(problem, rating, undefined));
      done(`Saved · Next review ${dateText(saved.nextReviewDate)}`);
    } catch (error) {
      form.querySelector("[role=alert]")!.textContent = message(error);
      button.disabled = false;
    }
  }

  return html`<form class="assessment" @change=${preview} @submit=${save}>
    <div class="review-labels"><span class="site">${siteName(current.slug)}</span>
      ${hints(current, plan)} ${videoHelp(current.slug, plan)}</div>
    <h2>${current.title}</h2>
    ${previous?.lastReviewedOn === localDay() ? html`<p class="same-day">Already rated today. Saving adds another attempt.</p>` : nothing}
    ${options("userDifficulty", "How difficult was this?", difficulties)}
    ${options("assistance", "How independently did you solve it?", assistance)}
    <details>
      <summary>Pattern, note &amp; problem details ${icon("down")}</summary>
      <div class="extras">
        ${labelFields(current, plan)}
        <label
          >Note for this attempt<textarea
            name="note"
            rows="2"
            maxlength="500"
            placeholder="What helped it click?"
          ></textarea>
        </label>
        <label
          >Problem title<input
            name="title"
            value=${current.title}
            maxlength="200"
        /></label>
      </div>
    </details>
    <div class="prediction">
      ${icon("calendar", 16)}<output
        >Choose both ratings to see the next date</output
      >
    </div>
    <div role="alert"></div>
    <button type="submit" class="primary wide" disabled>
      ${icon("check")} Save assessment
    </button>
  </form>`;
}
