import { html, nothing } from "lit-html";
import {
  siteName,
  type Problem,
  type ReviewObservation,
} from "../domain/model";
import { dateText, icon, problemLink, summary } from "./shared";
import { problemUrl } from "../integration/platforms";

export function historyPanel(
  p: Problem,
  history: ReviewObservation[],
  review: () => void,
) {
  return html`<section class="history">
    <h2>${problemLink(p.title, problemUrl(p.slug))}</h2>
    <p>
      ${[[siteName(p.slug), p.leetcodeDifficulty].filter(Boolean).join(" "), p.primaryPattern].filter(Boolean).join(" · ")}
    </p>
    <div class="prediction">
      ${icon("calendar")}Next review · ${dateText(p.nextReviewDate, true)}
    </div>
    <ol>
      ${history.map(
        (event) =>
          html`<li>
            <div class="when">
              ${dateText(event.reviewedOn, true)} ·
              ${event.kind === "FIRST_SOLVE" ? "First solve" : "Review " + (event.sequence - 1)}
            </div>
            <strong>${summary(event)}</strong>
            ${event.note ? html`<p>${event.note}</p>` : nothing}
            <small
              >Scheduled for ${dateText(event.scheduledReviewDate, true)} ·
              ${event.scheduledIntervalDays}${event.scheduledIntervalDays === 1 ? " day" : " days"}</small
            >
          </li>`,
      )}
    </ol>
    <button class="primary wide" @click=${review}>Record review</button>
  </section>`;
}
