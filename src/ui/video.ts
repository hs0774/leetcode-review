import { html, nothing } from "lit-html";
import {
  videoChoice,
  instructorName,
  type Item,
  type Plan,
} from "../domain/planning";
import { parseVideoId, videoFor } from "../integration/videos";
import { savedVideoId, setVideoChoice, setVideoId } from "../storage/plan";
import { icon, message } from "./shared";

export function videoSettings(plan: Plan) {
  let saved = videoChoice(plan.videoChoice);
  const initialName = typeof saved === "object" ? saved.instructor : "";
  const custom = initialName !== "";
  function changed(event: Event) {
    const form = event.currentTarget as HTMLFormElement;
    const select = form.querySelector("select")!;
    const field = form.querySelector("input")!;
    field.disabled = select.value !== "instructor";
    field.parentElement!.hidden = field.disabled;
    form.querySelector("[role=status]")!.textContent = "";
    form.querySelector("[role=alert]")!.textContent = "";
  }

  async function update(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const select = form.querySelector("select")!;
    const field = form.querySelector("input")!;
    const button = form.querySelector("button")!;
    const error = form.querySelector("[role=alert]")!;
    const status = form.querySelector("[role=status]")!;
    const instructor = instructorName(field.value);
    error.textContent = "";
    status.textContent = "";
    if (select.value === "instructor" && !instructor) {
      error.textContent =
        "Enter an instructor name or channel handle, up to 80 characters.";
      field.focus();
      return;
    }
    const next =
      select.value === "instructor" && instructor
        ? { instructor }
        : videoChoice(select.value);
    button.disabled = select.disabled = field.disabled = true;
    try {
      await setVideoChoice(saved, next);
      saved = next;
      if (typeof next === "object") field.value = next.instructor;
      status.textContent = "Saved";
    } catch (reason) {
      error.textContent = message(reason);
    } finally {
      button.disabled = select.disabled = false;
      field.disabled = select.value !== "instructor";
    }
  }

  return html`<form
    class="hint-settings video-settings"
    @input=${changed}
    @submit=${update}
  >
    <h2>Stuck?</h2>
    <label
      >Video help
      <select>
        <option value="neetcode" ?selected=${saved === "neetcode"}>
          NeetCode videos
        </option>
        <option value="instructor" ?selected=${custom}>
          Preferred instructor
        </option>
        <option value="all" ?selected=${saved === "all"}>
          All YouTube results
        </option>
      </select>
    </label>
    <label ?hidden=${!custom}
      >Instructor or channel
      <input
        type="text"
        maxlength="80"
        autocomplete="off"
        placeholder="e.g. Greg Hogg or take U forward"
        ?disabled=${!custom}
        value=${initialName}
      />
    </label>
    <p>
      <strong>Stuck?</strong> opens a matching video when available. Otherwise
      it searches YouTube for the problem and instructor. Saved videos take
      priority unless you choose All YouTube results.
    </p>
    <div role="alert"></div>
    <button type="submit" class="outline">Save video settings</button>
    <span role="status" aria-live="polite"></span>
  </form>`;
}

export function videoHelp(slug: string, plan: Plan) {
  const choice = videoChoice(plan.videoChoice);
  const saved = savedVideoId(plan, slug);
  const { kind, href } = videoFor(slug, saved, choice);
  const teacher = typeof choice === "object" ? choice.instructor : "NeetCode";
  const all = choice === "all";
  const compare =
    "Search YouTube for this problem across all teachers in a new tab";
  const personal = "Watch your saved YouTube video in a new tab";
  const description = {
    search: all
      ? compare
      : `Search YouTube for this problem with ${teacher} in a new tab`,
    default: `Watch ${teacher} on YouTube in a new tab`,
    saved: personal,
  };
  const alternate = all
    ? videoFor(slug, saved)
    : videoFor(slug, undefined, "all");
  return html`<span class="video-links">
    <a
      class="video-help"
      href=${href}
      target="_blank"
      rel="noopener noreferrer"
      title=${description[kind]}
      aria-description=${description[kind]}
      >${icon(kind === "search" ? "arrow" : "play", 14)} Stuck?</a
    >
    ${
      all && alternate.kind !== "saved"
        ? nothing
        : html`
            <a
              class="video-alternate"
              href=${alternate.href}
              target="_blank"
              rel="noopener noreferrer"
              title=${all ? personal : compare}
              aria-description=${all ? personal : compare}
              >${all ? "Saved video" : "All videos"}</a
            >
          `
    }
  </span>`;
}

export function videoEditor(
  item: Item,
  plan: Plan,
  done: (text: string) => void,
) {
  const { slug } = item;
  const expected = savedVideoId(plan, slug);
  const current = videoFor(slug, expected);
  async function save(e: SubmitEvent) {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const reset = e.submitter?.getAttribute("value") === "default";
    const id = reset
      ? undefined
      : parseVideoId(String(new FormData(form).get("video")));
    const error = form.querySelector("[role=alert]")!;
    if (!reset && !id) {
      error.textContent =
        "Use an HTTPS YouTube video link from youtube.com or youtu.be.";
      return;
    }
    const buttons = form.querySelectorAll("button");
    buttons.forEach((button) => (button.disabled = true));
    try {
      await setVideoId(slug, expected, id);
      done(reset ? "Default video option restored" : "Video saved");
    } catch (reason) {
      error.textContent = message(reason);
      buttons.forEach((button) => (button.disabled = false));
    }
  }
  return html`<form class="planning" @submit=${save}>
    <h2>${item.title}</h2>
    <p>
      This video takes priority over your preferred teacher for this problem. In
      All YouTube results mode, use the Saved video link to watch it. Only the
      video ID is saved locally. Backups exclude it.
    </p>
    <label
      >YouTube video URL
      <input
        type="url"
        name="video"
        required
        placeholder="https://youtu.be/…"
        @input=${(e: Event) => {
          const form = (e.currentTarget as HTMLInputElement).form!;
          form.querySelector("[role=alert]")!.textContent = "";
        }}
        value=${current.kind === "saved" ? current.href : ""}
      />
    </label>
    <div role="alert"></div>
    <button type="submit" class="primary wide">Save video</button>
    ${expected === undefined ? nothing : html`<button class="outline wide" type="submit" value="default" formnovalidate>Use default</button>`}
  </form>`;
}
