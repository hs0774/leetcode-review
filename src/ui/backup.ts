import { html } from "lit-html";
import type { Library } from "../storage/database";
import { validateBackup } from "../storage/backup";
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

  async function download() {
    try {
      const data = await db.backup();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      link.download = `revisit-${localDay()}.json`;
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
    const submit = form.querySelector("button[type=submit]")!;
    const summary = form.querySelector("p")!;
    submit.setAttribute("disabled", "");
    summary.textContent = "";
    alert("");
    if (!file) return;
    try {
      const data = validateBackup(JSON.parse(await file.text()));
      const current = await db.backup();
      if (input.files?.[0] !== file) return;
      const count = (n: number, unit: string) =>
        `${n} ${unit}${n === 1 ? "" : "s"}`;
      summary.textContent = `Replace all ${current.problems.length} existing problems and their history with ${count(data.problems.length, "problem")} and ${count(data.observations.length, "observation")} from this file? This cannot be undone.`;
      submit.removeAttribute("disabled");
      form.onsubmit = async (event) => {
        event.preventDefault();
        if (submit.hasAttribute("disabled")) return;
        submit.setAttribute("disabled", "");
        input.disabled = true;
        try {
          await db.restore(data, current.problems);
          done("Backup restored");
        } catch (error) {
          input.disabled = false;
          input.value = "";
          alert(message(error));
        }
      };
    } catch (error) {
      if (input.files?.[0] === file)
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
      Your library lives in this Chrome profile. Download a copy before removing
      the extension or switching devices.
    </p>
    <button class="primary" @click=${download}>
      ${icon("download")} Export JSON
    </button>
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
        <button class="danger" type="submit" disabled>
          ${icon("upload")} Replace library
        </button>
      </footer>
    </form>
  </div>`;
}
