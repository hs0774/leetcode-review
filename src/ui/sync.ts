import { html, nothing, render } from "lit-html";
import { icon } from "./shared";

const platforms = {
  leetcode: { label: "LeetCode", origin: "https://leetcode.com/*" },
  neetcode: { label: "NeetCode", origin: "https://neetcode.io/*" },
};
type Site = keyof typeof platforms;
type Settings = {
  identity: { account: string; repo: string; timezone: string };
  auto: boolean;
  repeat: "interval" | "first" | "all";
  days: number;
};
type Status = {
  checked?: number;
  busy?: boolean;
  error?: string;
  added?: number;
  total?: number;
};
const sites = Object.keys(platforms) as Site[];

class SiteSync extends HTMLElement {
  private site!: Site;
  private draft?: Settings;
  private dirty = false;
  private loading = false;
  private error = "";
  private confirm = false;
  private state?: Status;

  connectedCallback() {
    this.site = this.getAttribute("site") as Site;
    const key = this.site + "Status";
    chrome.storage.onChanged.addListener(this.update);
    void chrome.storage.local.get([this.site, key]).then((data) => {
      this.draft = data[this.site] as Settings | undefined;
      this.state = data[key] as Status | undefined;
      this.draw();
    });
  }
  disconnectedCallback() {
    chrome.storage.onChanged.removeListener(this.update);
  }
  private update = (
    changes: Record<string, chrome.storage.StorageChange>,
    area: string,
  ) => {
    if (area !== "local") return;
    const key = this.site + "Status";
    if (changes[this.site]) {
      this.draft = changes[this.site]!.newValue as Settings | undefined;
      this.dirty = false;
      this.confirm = false;
    }
    if (changes[key]) this.state = changes[key]!.newValue as Status | undefined;
    this.draw();
  };
  private async send(type: string) {
    if (this.loading) return;
    this.error = "";
    this.loading = true;
    this.confirm = false;
    this.draw();
    try {
      if (
        type === "pair" &&
        !(await chrome.permissions.request({
          permissions: ["nativeMessaging"],
          origins: [platforms[this.site].origin],
        }))
      )
        throw new Error("Access declined. Sync is off.");
      const response = await chrome.runtime.sendMessage({
        site: this.site,
        type,
        auto: this.draft?.auto,
        repeat: this.draft?.repeat,
        days: this.draft?.days,
      });
      if (!response?.ok)
        throw new Error(
          response?.error || "Reopen the dashboard and try again.",
        );
    } catch (e) {
      const message = e instanceof Error ? e.message : "Connection failed.";
      this.error = /native messaging host|native host/i.test(message)
        ? "Install or re-pair the local helper. See Setup and privacy below."
        : message;
    } finally {
      this.loading = false;
      this.draw();
    }
  }
  private edit(field: Partial<Settings>) {
    this.draft = { ...this.draft!, ...field };
    this.dirty = true;
    this.confirm = false;
    this.draw();
  }
  private draw() {
    const { label } = platforms[this.site];
    const d = this.draft;
    const busy = this.state?.busy || this.loading;
    const state = this.state;
    const disabled = busy || this.dirty;
    render(
      html`<section aria-label=${label + " sync"}>
        <div class="pair">
          <strong>${label}</strong>
          ${
            d
              ? html`<button
                  class="quiet"
                  ?disabled=${this.loading}
                  @click=${() => this.send("off")}
                >
                  Disconnect
                </button>`
              : html`<button
                  class="outline"
                  ?disabled=${this.loading}
                  @click=${() => this.send("pair")}
                >
                  Connect ${label}
                </button>`
          }
        </div>
        ${
          d
            ? html`<p class="identity">
                  @${d.identity.account} →
                  <a
                    href=${"https://github.com/" + d.identity.repo}
                    target="_blank"
                    rel="noopener noreferrer"
                    >${d.identity.repo} ${icon("arrow", 13)}</a
                  >
                </p>
                <form
                  @submit=${(e: Event) => {
                    e.preventDefault();
                    void this.send("save");
                  }}
                >
                  <div class="sync-fields">
                    <label
                      >Sync mode<select
                        ?disabled=${busy}
                        @change=${(e: Event) => this.edit({ auto: (e.target as HTMLSelectElement).value === "auto" })}
                      >
                        <option value="manual" ?selected=${!d.auto}>
                          Manual
                        </option>
                        <option value="auto" ?selected=${d.auto}>
                          Automatic
                        </option>
                      </select></label
                    >
                    <label
                      >Accepted solutions<select
                        ?disabled=${busy}
                        @change=${(e: Event) => this.edit({ days: d.days > 0 && d.days <= 36500 ? d.days : 30, repeat: (e.target as HTMLSelectElement).value as Settings["repeat"] })}
                      >
                        <option
                          value="interval"
                          ?selected=${d.repeat === "interval"}
                        >
                          Repeat after…
                        </option>
                        <option value="all" ?selected=${d.repeat === "all"}>
                          All accepted
                        </option>
                        <option value="first" ?selected=${d.repeat === "first"}>
                          First per problem
                        </option>
                      </select></label
                    >
                  </div>
                  ${
                    d.repeat === "interval"
                      ? html`<label class="gap"
                          >Wait
                          <input
                            aria-label="Days between synced solves"
                            type="number"
                            required
                            min="1"
                            max="36500"
                            .value=${d.days ? String(d.days) : ""}
                            ?disabled=${busy}
                            @input=${(e: Event) => {
                              d.days = Number(
                                (e.target as HTMLInputElement).value,
                              );
                              this.dirty = true;
                              this.confirm = false;
                              this.draw();
                            }}
                          />
                          days per problem</label
                        >`
                      : nothing
                  }
                  ${this.dirty ? html`<button class="primary" ?disabled=${busy}>Save ${label} settings</button>` : nothing}
                </form>
                ${
                  this.confirm
                    ? html`<p>
                          Scan all available history with these rules? This may
                          take several minutes and add older commits. Existing
                          commits stay intact.
                        </p>
                        <div class="actions">
                          <button
                            class="primary"
                            @click=${() => this.send("history")}
                          >
                            Import history</button
                          ><button
                            class="quiet"
                            @click=${() => {
                              this.confirm = false;
                              this.draw();
                            }}
                          >
                            Cancel
                          </button>
                        </div>`
                    : html`<div class="actions">
                        <button
                          class="outline"
                          ?disabled=${disabled}
                          @click=${() => this.send("now")}
                        >
                          Sync now
                        </button>
                        <button
                          class="quiet"
                          ?disabled=${disabled}
                          @click=${() => {
                            this.confirm = true;
                            this.draw();
                          }}
                        >
                          Scan all history
                        </button>
                      </div>`
                }
                <p aria-live="polite">
                  ${state?.busy ? "Checking accepted solutions…" : state?.checked && !state.error ? `${state.added} added · ${state.total} archived · ${new Date(state.checked * 1000).toLocaleString()}` : nothing}
                </p>`
            : nothing
        }
        <div role="alert">${this.error || (d && state?.error) || ""}</div>
      </section>`,
      this,
    );
  }
}
customElements.define("site-sync", SiteSync);

export function syncPanel() {
  return html`<div class="sync-settings">
    <h2>Save accepted solutions</h2>
    <p>
      Connect either site to a private GitHub repo. Only accepted code and
      submission details go to GitHub. Ratings and notes stay here.
    </p>
    ${sites.map((site) => html`<site-sync site=${site}></site-sync>`)}
    <details>
      <summary>Setup and privacy ${icon("down")}</summary>
      <p>
        Install the
        <a href="setup.html" rel="noopener noreferrer" target="_blank"
          >Revisit Git helper</a
        >
        for Chrome on macOS or Linux. Use this extension ID
      </p>
      <code>${chrome.runtime.id}</code>
      <p>
        Sign in on each connected site. Turn off other auto-commit tools. Sync
        opens a temporary background tab to read your submissions. Leave it in
        the background.
      </p>
      <p>
        Automatic mode checks after submission, at Chrome startup and every 12
        hours. Reload already-open problem tabs. Sync now checks recent
        activity. Scan all history includes older attempts.
      </p>
      <p>
        Days are counted from the last archived solve per problem, using your
        configured time zone. Disconnect to stop future checks and remove site
        access.
      </p>
    </details>
  </div>`;
}
