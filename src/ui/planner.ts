import { html, nothing, render } from "lit-html";
import { localDay } from "../domain/dates";
import { siteName } from "../domain/model";
import { nextIndex, sessionIndex, slides, type Item, type Plan, type Session } from "../domain/planning";
import { identify, problemUrl } from "../integration/platforms";
import { promptEnabled, promptNames, setPrompt } from "../integration/prompts";
import type { Library } from "../storage/database";
import { changePlan, planItems } from "../storage/plan";
import { dateText, message } from "./shared";
import { hints, reviewDisplay } from "./topics";
import { videoSettings } from "./video";

type Done = (text: string) => void;

export async function reviewOptions(plan: Plan, done: Done) {
  const flags = await Promise.all(promptNames.map(promptEnabled));
  const daily = plan.daily;

  async function schedule(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const fields = new FormData(form);
    const cadence = fields.get("cadence");
    const time = String(fields.get("time"));
    const count = Number(fields.get("count"));
    const off = cadence === "off";
    try {
      if (!off && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
          !Number.isInteger(count) || count < 1 || count > 150))
        throw new Error("Choose a time and between 1 and 150 problems.");
      await changePlan(current => {
        if (JSON.stringify(current.daily) !== JSON.stringify(daily))
          throw new Error("Daily settings changed. Reopen Review options before saving.");
        if (off) {
          delete current.daily;
          delete current.session;
        } else {
          current.daily = { time, count, weekdays: cadence === "weekdays" };
        }
      });
      done(off ? "Automatic opening is off" : "Daily review settings saved");
    } catch (error) {
      form.querySelector("[role=alert]")!.textContent = message(error);
    }
  }

  return html`<div class="planning">
    ${reviewDisplay(plan)}
    ${videoSettings(plan)}
    <h2>After Submit</h2>
    <p>Open the rating popup after a Submit click, whatever the result.
       Only Save assessment records an attempt. Requires Chrome 127+ and access
       to each chosen site.</p>
    ${promptNames.map((site, i) => html`<div class="choice-row">
      <strong>${site}</strong>
      <button class="outline" aria-label=${`After Submit on ${site}`}
        aria-pressed=${String(flags[i])}
        @click=${async (event: Event) => {
          const button = event.currentTarget as HTMLButtonElement;
          const alert = button.parentElement!.querySelector("[role=alert]")!;
          const enable = button.getAttribute("aria-pressed") !== "true";
          button.disabled = true;
          alert.textContent = "";
          try {
            await setPrompt(site, enable);
          } catch (error) {
            alert.textContent = message(error);
          } finally {
            const on = await promptEnabled(site);
            button.setAttribute("aria-pressed", String(on));
            button.textContent = on ? "On" : "Off";
            button.disabled = false;
          }
        }}>${flags[i] ? "On" : "Off"}</button>
      <span role="alert"></span>
    </div>`)}
    <form @submit=${schedule} novalidate>
      <h2>Daily reviews</h2>
      <p>Open the first due problem at local time. Use Revisit on that tab
        to advance one at a time. Changes apply to future openings.</p>
      <label>Automatically open
        <select name="cadence">
          <option value="off" ?selected=${!daily}>Off</option>
          <option value="daily" ?selected=${daily && !daily.weekdays}>Every day</option>
          <option value="weekdays" ?selected=${daily?.weekdays}>Weekdays</option>
        </select>
      </label>
      <div class="fields">
        <label>Local time<input name="time" type="time" value=${daily?.time ?? "09:00"}></label>
        <label>Up to this many<input name="count" type="number" min="1" max="150"
          value=${daily?.count ?? 1}></label>
      </div>
      <p>Both sites count. No due problems means no tab. Keep Chrome open.
        Alarms delayed by 15 minutes or more are skipped.</p>
      <div role="alert"></div>
      <button class="primary wide">Save daily settings</button>
    </form>
  </div>`;
}

export function arrange(items: Item[], plan: Plan, today: string, done: Done) {
  const days = [...new Set(items.map(p => p.nextReviewDate <= today ? today : p.nextReviewDate))].sort();
  if (!days.length) return html`<p>Add a problem first to plan your order.</p>`;
  let day = days[0]!;
  let cards = slides(items, plan, day, today);
  let dragging: number | undefined;

  function move(from: number, to: number, deck: HTMLElement) {
    if (from === to || to < 0 || to >= cards.length) return;
    cards.splice(to, 0, cards.splice(from, 1)[0]!);
    dragging = undefined;
    draw(deck);
    const card = deck.children[to] as HTMLElement;
    card.focus();
    card.scrollIntoView({block:"nearest", inline:"center"});
  }

  function draw(deck: HTMLElement) {
    render(cards.map((p, i) => html`<article class="slide" tabindex="0" draggable="true"
      @dragstart=${(e: DragEvent) => {
        dragging = i;
        e.dataTransfer?.setData("text/plain", String(i));
      }}
      @dragend=${() => { dragging = undefined; }}
      @dragover=${(e: DragEvent) => { if (dragging !== undefined) e.preventDefault(); }}
      @drop=${(e: DragEvent) => {
        e.preventDefault();
        if (dragging !== undefined) move(dragging, i, deck);
      }}>
      <span>${i + 1} / ${cards.length} · ${siteName(p.slug)}</span>
      <div><strong>${p.title}</strong>
        <div class="review-labels">${hints(p, plan)}</div>
      </div>
      <div class="actions">
        <button type="button" class="outline" ?disabled=${i === 0}
          @click=${() => move(i, i - 1, deck)}>Earlier</button>
        <button type="button" class="outline" ?disabled=${i + 1 === cards.length}
          @click=${() => move(i, i + 1, deck)}>Later</button>
      </div>
    </article>`), deck);
  }
  const deck = document.createElement("div");
  deck.className = "slides";
  draw(deck);
  return html`<section class="planning">
    <h2>Review order</h2>
    <p>Drag a card or use Earlier and Later. Only the selected day’s order
       changes. Due dates and a sequence already started stay the same.</p>
    <label>Day
      <select @change=${(e: Event) => {
        day = (e.target as HTMLSelectElement).value;
        cards = slides(items, plan, day, today);
        dragging = undefined;
        draw(deck);
        deck.scrollLeft = 0;
      }}>
        ${days.map(d => html`<option value=${d}>${d === today ? "Today and overdue" : dateText(d, true)}</option>`)}
      </select>
    </label>
    ${deck}
    <p>Save before switching days. Future cards show problems due on that date.
       Overdue problems may also be available by then.</p>
    <div role="alert"></div>
    <button class="outline wide" @click=${() => {
      cards = slides(items, { ...plan, order: {} }, day, today);
      draw(deck);
      deck.scrollLeft = 0;
    }}>Preview default order</button>
    <button class="primary wide" @click=${async (e: Event) => {
      const button = e.currentTarget as HTMLButtonElement;
      const selected = day;
      const order = cards.map(p => p.slug);
      try {
        const defaults = slides(items, { ...plan, order: {} }, selected, today);
        await changePlan(current => {
          if (today !== localDay() ||
              JSON.stringify(current.order[selected]) !== JSON.stringify(plan.order[selected]))
            throw new Error("The day or its order changed. Reopen Review order before saving.");
          if (defaults.every((item, i) => item.slug === order[i]))
            delete current.order[selected];
          else current.order[selected] = order;
        });
        done("Review order saved");
      } catch (error) {
        button.parentElement!.querySelector("[role=alert]")!.textContent = message(error);
      }
    }}>Save this order</button>
  </section>`;
}

// Advancing is explicit even after a save. Reuse only the active problem tab
// from which the user chose Next or Skip. No snooze or record call here.
export function sequence(db: Library, session: Session, current: Item, items: Item[], done: Done) {
  const index = sessionIndex(session, items, current.slug);
  if (session.slugs[index] !== current.slug) return nothing;
  const due = current.nextReviewDate <= session.day;
  async function advance(event: Event) {
    const button = event.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
      if (tab?.id === undefined || !tab.url || tab.pendingUrl ||
          identify(tab.url)?.slug !== current.slug)
        throw new Error("Reopen Revisit on the current problem.");
      const next = await changePlan(async plan => {
        const active = plan.session;
        const latest = await planItems(db, plan);
        if (!plan.daily || !active || active.day !== session.day || active.day !== localDay() ||
            active.index !== session.index || active.slugs[index] !== current.slug ||
            sessionIndex(active, latest, current.slug) !== index)
          throw new Error("This sequence changed. Reopen Revisit.");
        active.index = nextIndex({ ...active, index }, latest);
        return active.slugs[active.index];
      });
      if (!next) return done("End of today’s sequence");
      const live = await chrome.tabs.get(tab.id);
      if (!live.active || live.pendingUrl || !live.url || identify(live.url)?.slug !== current.slug)
        throw new Error("Tab changed. Resume from the dashboard.");
      await chrome.tabs.update(tab.id, {url: problemUrl(next)});
      window.close();
    } catch (error) {
      button.disabled = false;
      button.parentElement!.querySelector("[role=alert]")!.textContent = message(error);
    }
  }
  return html`<div class="choice-row sequence">
    <span>Daily review ${index + 1} of ${session.slugs.length}</span>
    <button class="outline" title="Advance in this tab without saving an assessment or changing dates"
      @click=${advance}>${due ? "Skip" : nextIndex({ ...session, index }, items) === session.slugs.length ? "Finish" : "Next"}</button>
    <span role="alert"></span>
  </div>`;
}

export function resume(plan: Plan, items: Item[], day: string) {
  const run = plan.session;
  if (!plan.daily || !run || run.day !== day) return nothing;
  const index = sessionIndex(run, items);
  const current = items.find(p => p.slug === run.slugs[index]);
  if (!current) return nothing;
  return html`<p class="resume">
    <a href=${problemUrl(current.slug)} target="_blank" rel="noopener noreferrer">
      Resume daily review ${index + 1} of ${run.slugs.length} · ${current.title}
    </a>
    ${hints(current, plan)}
    Open the pin there to advance or skip.
  </p>`;
}
