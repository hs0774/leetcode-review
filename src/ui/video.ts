import { html, nothing } from "lit-html";
import type { Item, Plan } from "../domain/planning";
import { parseVideoId, videoFor } from "../integration/videos";
import { savedVideoId, setVideoId } from "../storage/plan";
import { icon, message } from "./shared";

export function videoHelp(slug: string, plan: Plan) {
  const { kind, href } = videoFor(slug, savedVideoId(plan, slug));
  const description = {
    search: "Search YouTube for this problem in a new tab",
    default: "Watch NeetCode on YouTube in a new tab",
    saved: "Watch your saved YouTube video in a new tab",
  };
  return html`<a
    class="video-help"
    href=${href}
    target="_blank"
    rel="noopener noreferrer"
    title=${description[kind]}
    >${icon(kind === "search" ? "arrow" : "play", 14)}
    ${kind === "search" ? "Find a video" : "Watch solution"}</a
  >`;
}

export function videoEditor(
  item: Item,
  plan: Plan,
  done: (text: string) => void,
) {
  const { slug } = item;
  const expected = savedVideoId(plan, slug);
  const current = videoFor(slug, expected);
  const fallback =
    videoFor(slug).kind === "search" ? "YouTube search" : "NeetCode video";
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
      Choose your own video for this problem on this site. The default is a
      ${fallback}. Revisit saves only the video ID in this browser profile.
      Backups exclude it.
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
