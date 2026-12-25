import { html } from "lit-html";
import type { Library } from "../storage/database";
import { validateBackup } from "../storage/backup";
import { exportPlans, planFormat, previewPlans } from "../storage/plan-backup";
import { localDay } from "../domain/dates";
import { message, icon } from "./shared";

export function backupPanel(
  db: Library,
  done: (message: string) => void,
  close: () => void,
) {
  function alert(text: string) {
    document.querySelector("#dialog [role=alert]")!.textContent = text;
  }

  async function download(unrated: boolean) {
    try {
      const data = unrated ? await exportPlans(db) : await db.backup();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      link.download = `${data.format}-${localDay()}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    } catch (error) {
      alert(message(error));
    }
  }

  async function preview(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const form = input.form!;
    const file = input.files?.[0];
    const submit = form.querySelector<HTMLButtonElement>(
      "button[type=submit]",
    )!;
    const summary = form.querySelector("p")!;
    form.onsubmit = null;
    submit.disabled = true;
    summary.textContent = "";
    alert("");
    if (!file) return;
    try {
      const value: unknown = JSON.parse(await file.text());
      const isPlan =
        value &&
        typeof value === "object" &&
        "format" in value &&
        value.format === planFormat;
      let confirm: () => Promise<string>;
      if (isPlan) {
        const { total, missing, restore } = await previewPlans(db, value);
        if (input.files?.[0] !== file || !form.isConnected) return;
        submit.textContent = "Add missing plans";
        submit.className = "primary";
        summary.textContent = `Unrated plans · ${missing} new · ${total - missing} already listed. Existing plans and reviews stay unchanged.`;
        if (!missing) return;
        confirm = async () => {
          const added = await restore();
          return `Added ${added} unrated · ${total - added} already listed`;
        };
      } else {
        const data = validateBackup(value);
        const current = await db.backup();
        if (input.files?.[0] !== file || !form.isConnected) return;
        const count = (n: number, unit: string) =>
          `${n} ${unit}${n === 1 ? "" : "s"}`;
        submit.textContent = "Replace library";
        submit.className = "danger";
        summary.textContent = `Replace all ${current.problems.length} existing assessed problems and their history with ${count(data.problems.length, "problem")} and ${count(data.observations.length, "observation")} from this file? This cannot be undone. Unrated plans are stored separately.`;
        confirm = async () => {
          await db.restore(data, current.problems);
          return "Backup restored";
        };
      }
      submit.disabled = false;
      form.onsubmit = async (event) => {
        event.preventDefault();
        if (submit.disabled || input.files?.[0] !== file) return;
        submit.disabled = true;
        input.disabled = true;
        try {
          done(await confirm());
        } catch (error) {
          input.disabled = false;
          input.value = "";
          alert(message(error));
        }
      };
    } catch (error) {
      if (form.isConnected && input.files?.[0] === file)
        alert(
          error instanceof SyntaxError
            ? "Invalid JSON file. Nothing was replaced."
            : message(error),
        );
    }
  }
  return html`<div class="backups">
    <h2>Back up your reviews</h2>
    <p>
      Export assessed reviews and Unrated plans separately. Keep both files
      private. On a new device, restore reviews first, then add missing plans.
    </p>
    <div class="actions">
      <button class="primary" @click=${() => download(false)}>
        ${icon("download")} Export JSON
      </button>
      <button class="outline" @click=${() => download(true)}>
        ${icon("download")} Export unrated plans
      </button>
    </div>
    <form>
      <label
        >Restore from a JSON backup<input
          type="file"
          accept=".json,application/json"
          @change=${preview}
      /></label>
      <p></p>
      <div role="alert"></div>
      <footer>
        <button type="button" class="outline" @click=${close}>Cancel</button>
        <button class="danger" type="submit" disabled>Replace library</button>
      </footer>
    </form>
  </div>`;
}
