import { html, nothing } from "lit-html";
import {
  labelSchema,
  levels,
  siteName,
  type ProblemDetails,
} from "../domain/model";
import type { Item, Plan } from "../domain/planning";
import { suggestion, topicFor, topics } from "../domain/topics";
import type { Library } from "../storage/database";
import { changePlan, editDraftLabels } from "../storage/plan";
import { message } from "./shared";

export function reviewDisplay(plan: Plan) {
  const toggle = (key: "showTopic" | "showDifficulty", text: string) =>
    html`<label class="hint-option">
      <input
        type="checkbox"
        .checked=${!!plan[key]}
        @change=${async (e: Event) => {
          const check = e.currentTarget as HTMLInputElement;
          const alert = check
            .closest("section")!
            .querySelector("[role=alert]")!;
          alert.textContent = "";
          check.disabled = true;
          const value = check.checked;
          try {
            await changePlan((current) => {
              current[key] = value;
            });
          } catch (error) {
            check.checked = !value;
            alert.textContent = message(error);
          } finally {
            check.disabled = false;
          }
        }}
      />
      ${text}
    </label>`;
  return html`<section class="hint-settings">
    <h2>Review display</h2>
    <p>
      Show these hints in Revisit. Missing labels use offline suggestions when
      available. Your personal ratings stay in History and Recent.
    </p>
    ${toggle("showTopic", "Show topic")}
    ${toggle("showDifficulty", "Show problem difficulty")}
    <div role="alert"></div>
  </section>`;
}

export function hints(problem: ProblemDetails, plan: Plan) {
  const known = suggestion(problem.slug);
  const level = problem.leetcodeDifficulty ?? known?.level;
  return html` ${
    plan.showTopic
      ? html`<span
          class="topic-hint"
          title=${problem.primaryPattern ? "Saved pattern" : known ? "Suggested topic" : "Topic not set"}
          >${topicFor(problem)}</span
        >`
      : nothing
  }
  ${
    plan.showDifficulty
      ? html`<span
          class="level-hint"
          data-level=${level ?? ""}
          title=${problem.leetcodeDifficulty ? "Saved problem difficulty" : known ? "Suggested problem difficulty" : "Difficulty not set"}
          >${level ?? "Difficulty unknown"}</span
        >`
      : nothing
  }`;
}

export function topicPicker(
  items: Item[],
  day: string,
  selected: string | undefined,
  choose: (topic?: string) => void,
) {
  const counts = new Map<string, { due: number; total: number }>();
  for (const item of items) {
    const topic = topicFor(item);
    const count = counts.get(topic) ?? { due: 0, total: 0 };
    count.total++;
    if (item.nextReviewDate <= day) count.due++;
    counts.set(topic, count);
  }
  const standard = new Set<string>(topics);
  const other = [...counts.keys()].filter((t) => !standard.has(t)).sort();
  return html`<section class="topics">
    <p>
      Filter the dashboard by topic. Counts include unrated plans. Daily reviews
      still use all topics.
    </p>
    <button
      class="quiet"
      aria-pressed=${String(!selected)}
      @click=${() => choose()}
    >
      All topics · ${items.length}
    </button>
    <div class="topic-grid">
      ${[...topics, ...other].map((topic) => {
        const { due, total } = counts.get(topic) ?? { due: 0, total: 0 };
        return html`<button
          class="topic-card"
          ?disabled=${total === 0}
          aria-pressed=${String(topic === selected)}
          @click=${() => choose(topic)}
        >
          <strong>${topic}</strong><span>${due} due · ${total} total</span>
        </button>`;
      })}
    </div>
    <p>Use the pencil beside a problem to edit its topic and difficulty.</p>
  </section>`;
}

export function labelFields(current: ProblemDetails, display?: Plan) {
  const known = suggestion(current.slug);
  return html`<label
      >Primary pattern<input
        name="pattern"
        list="topic-list"
        value=${current.primaryPattern}
        maxlength="80"
        placeholder=${known && (!display || display.showTopic) ? known.topic : "Choose a topic or type a pattern"}
    /></label>
    <datalist id="topic-list">
      ${topics.map((topic) => html`<option value=${topic}></option>`)}
    </datalist>
    <label
      >${siteName(current.slug)} difficulty<select name="level">
        <option value="">
          ${known && (!display || display.showDifficulty) ? "Suggested · " + known.level : "Unknown"}
        </option>
        ${levels.map((level) => html`<option ?selected=${level === current.leetcodeDifficulty}>${level}</option>`)}
      </select></label
    >`;
}

export function readLabels(fields: FormData) {
  return labelSchema.parse({
    primaryPattern: String(fields.get("pattern") ?? "").trim(),
    leetcodeDifficulty: fields.get("level") || null,
  });
}

export function labelEditor(
  db: Library,
  item: Item,
  done: (text: string) => void,
) {
  async function save(e: SubmitEvent) {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const button = form.querySelector("button")!;
    button.disabled = true;
    try {
      const labels = readLabels(new FormData(form));
      if ("lastObservationId" in item) await db.editLabels(item, labels);
      else await editDraftLabels(db, item, labels);
      done("Problem labels saved");
    } catch (error) {
      form.querySelector("[role=alert]")!.textContent = message(error);
      button.disabled = false;
    }
  }
  return html`<form class="planning" @submit=${save}>
    <h2>${item.title}</h2>
    <p>
      Choose a topic or type your own pattern. A saved pattern takes priority
      over the suggested topic. Labels never change review dates or ratings.
    </p>
    ${labelFields(item)}
    <div role="alert"></div>
    <button type="submit" class="primary wide">Save labels</button>
  </form>`;
}
