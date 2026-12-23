import { chromium } from "playwright";
import { resolve, join } from "node:path";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";

const profile = await mkdtemp(join(tmpdir(), "revisit-chromium-"));
const dist = resolve("dist");
const errors = [];
let context;
async function launch() {
  context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: true,
    args: [
      `--disable-extensions-except=${dist}`,
      `--load-extension=${dist}`,
      "--enable-unsafe-extension-debugging",
    ],
    viewport: { width: 1200, height: 800 },
    timezoneId: "America/New_York",
  });
  context.setDefaultTimeout(5000);
  const watch = (page) => page.on("pageerror", (err) => errors.push(err));
  context.on("page", watch);
  await context.route("https://leetcode.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<title>Two Sum - LeetCode</title><main>Offline fixture</main>",
    }),
  );
  const page = context.pages()[0];
  watch(page);
  const cdp = await context.browser().newBrowserCDPSession();
  const { extensions } = await cdp.send("Extensions.getExtensions");
  const extension = extensions.find((e) => e.name.startsWith("Revisit"));
  assert(extension?.enabled);
  const { id } = extension;
  console.log("Revisit ID", id);
  return { page, cdp, id, base: `chrome-extension://${id}/` };
}

async function until(read) {
  for (let i = 0; i < 80; i++) {
    const value = await read();
    if (value) return value;
    await wait(50);
  }
  throw new Error("Timed out waiting for the action popup");
}

// Chrome action popups are targets outside Playwright's tab list. Exercise
// the built extension via the browser's action, without mocking chrome.tabs.
async function capture({ page, cdp, id, base }) {
  await page.goto(
    "https://leetcode.com/problems/two-sum/description/?example=1",
  );
  const [tab] = (
    await cdp.send("Target.getTargets", { filter: [{ type: "tab" }] })
  ).targetInfos;
  await cdp.send("Extensions.triggerAction", { id, targetId: tab.targetId });
  const popup = await until(async () =>
    (await cdp.send("Target.getTargets")).targetInfos.find(
      (t) => t.url === base + "popup.html",
    ),
  );
  const { sessionId } = await cdp.send("Target.attachToTarget", {
    targetId: popup.targetId,
  });
  let commandId = 0;
  function evaluate(expression) {
    const id = ++commandId;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("No response from popup")),
        5000,
      );
      function receive(event) {
        if (event.sessionId !== sessionId) return;
        const data = JSON.parse(event.message);
        if (data.id !== id) return;
        clearTimeout(timeout);
        cdp.off("Target.receivedMessageFromTarget", receive);
        if (data.error || data.result.exceptionDetails)
          reject(new Error(event.message));
        else resolve(data.result.result.value);
      }
      cdp.on("Target.receivedMessageFromTarget", receive);
      cdp
        .send("Target.sendMessageToTarget", {
          sessionId,
          message: JSON.stringify({
            id,
            method: "Runtime.evaluate",
            params: { expression, returnByValue: true },
          }),
        })
        .catch(reject);
    });
  }
  const title = await until(() =>
    evaluate('document.querySelector("h2")?.textContent'),
  );
  assert.equal(title, "Two Sum");
  assert(
    await evaluate('document.querySelector("button[type=submit]").disabled'),
  );
  const click = (selector) =>
    evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  assert.equal(
    await evaluate('document.querySelectorAll("input:checked").length'),
    0,
  );
  assert.equal(
    await evaluate(
      'document.querySelector("button[type=submit]").getBoundingClientRect().bottom <= 600',
    ),
    true,
  );
  await click("[value=HARD]");
  assert(
    await evaluate('document.querySelector("button[type=submit]").disabled'),
  );
  await click("[value=SIGNIFICANT_HELP]");
  assert.match(
    await evaluate('document.querySelector("output").textContent'),
    /2 days/,
  );
  await click("button[type=submit]");
  await until(() =>
    evaluate(
      'document.querySelector("#status")?.textContent.includes("Saved")',
    ),
  );
  console.log(
    "Toolbar action, activeTab URL, two ratings, preview and save passed",
  );
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const shot = async (page, name) => {
  if (!process.env.REVISIT_SCREENSHOTS) return;
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.allSettled(document.getAnimations().map((a) => a.finished));
  });
  await page.screenshot({
    path: join(process.env.REVISIT_SCREENSHOTS, name + ".png"),
  });
};
async function download(page) {
  await button(page, "Backup").click();
  const result = page.waitForEvent("download");
  await button(page, "Export JSON").click();
  const file = await result;
  const data = JSON.parse(await readFile(await file.path(), "utf8"));
  await button(page, "Cancel").click();
  return data;
}

async function testDashboard({ page, base }) {
  await page.goto(base + "dashboard.html");
  await page.getByText("All caught up").waitFor();
  await button(page, "Add problem").click();
  await page
    .getByLabel("LeetCode or NeetCode problem URL")
    .fill("https://leetcode.com/problems/two-sum/submissions/1234/");
  await button(page, "Continue").click();
  await page.getByRole("heading", { name: "Record review" }).waitFor();
  assert.equal(await page.locator("input:checked").count(), 0);
  await button(page, "Close").click();
  await shot(page, "empty");
  const first = await download(page);
  assert.equal(first.observations.length, 1);
  const later = async (days) => {
    await page.clock.setFixedTime(
      new Date(
        Date.parse(first.observations[0].reviewedOn + "T16:00:00Z") +
          days * 86400000,
      ),
    );
    await page.reload();
  };
  await later(3);
  await page.getByText("1 day overdue").waitFor();
  await button(page, "Not today").click();
  await page.getByText("All caught up").waitFor();
  await button(page, "Upcoming").click();
  await page.getByText("Tomorrow", { exact: true }).waitFor();
  const snoozed = await download(page);
  assert.deepEqual(snoozed.observations, first.observations);
  assert.equal(snoozed.problems[0].intervalDays, 2);
  assert.notEqual(
    snoozed.problems[0].nextReviewDate,
    first.problems[0].nextReviewDate,
  );

  await later(4);
  await button(page, "Record review").click();
  await page.getByText("Okay", { exact: true }).click();
  await page.getByText("Independent", { exact: true }).click();
  await shot(page, "assessment");
  await button(page, "Save assessment").click();
  await page.getByText("All caught up").waitFor();

  const popup = await context.newPage();
  await popup.setViewportSize({ width: 398, height: 600 });
  await popup.goto(base + "popup.html");
  await button(popup, "Add problem").click();
  const input = popup.getByLabel("LeetCode or NeetCode problem URL");
  await input.fill("https://example.org/problems/test/");
  await button(popup, "Continue").click();
  assert.equal(await input.evaluate((el) => el.validity.valid), false);
  await input.fill(
    "https://leetcode.com/problems/longest-substring-without-repeating-characters/",
  );
  await button(popup, "Continue").click();
  await popup.getByText("Brutal", { exact: true }).click();
  await popup.getByText("Needed solution", { exact: true }).click();
  await shot(popup, "popup");
  await popup.locator("summary").click();
  await popup.getByLabel("Primary pattern").fill("Sliding Window");
  await popup
    .getByLabel("Note for this attempt")
    .fill("Think about the left pointer.");
  await popup.getByLabel("LeetCode difficulty").selectOption("Medium");
  await button(popup, "Save assessment").click();
  await popup.getByText("All caught up").waitFor();
  await popup.close();
  await button(page, "All").click();
  await page.locator(".row").nth(1).waitFor();
  await button(page, "Recent").click();
  assert.equal(await page.locator(".row").count(), 2);
  await later(8);
  await page.locator(".row").nth(1).waitFor();
  assert.equal(
    await page.getByText("Sliding Window", { exact: false }).count(),
    0,
  );
  await shot(page, "due");
  await page.getByRole("button", { name: /History for Longest/ }).click();
  await page.getByText("LeetCode Medium · Sliding Window").waitFor();
  await page.getByText("Think about the left pointer.").waitFor();
  await button(page, "Close").click();
  await button(page, "History for Two Sum").click();
  await page.locator(".history li").nth(1).waitFor();
  assert.equal(await page.locator(".history li").count(), 2);
  await shot(page, "history");
  await button(page, "Close").click();
  const tab = context.waitForEvent("page");
  await page.getByRole("link", { name: "Two Sum" }).click();
  const problem = await tab;
  await problem.waitForURL("https://leetcode.com/problems/two-sum/");
  await problem.close();
  console.log(
    "Dashboard views, snooze, return tomorrow, manual capture, metadata, cold queue, history and canonical links passed",
  );

  const before = await download(page);
  assert.equal(before.observations.length, 3);
  await button(page, "Backup").click();
  const upload = (buffer) =>
    page.locator("input[type=file]").setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(buffer),
    });
  await upload("invalid");
  await page.getByText(/Invalid JSON/).waitFor();
  assert(await button(page, "Replace library").isDisabled());
  await upload(JSON.stringify(first));
  await page.getByText(/Replace all 2 existing/).waitFor();
  await button(page, "Cancel").click();
  assert.deepEqual((await download(page)).observations, before.observations);
  await button(page, "Backup").click();
  await upload(JSON.stringify(first));
  await button(page, "Replace library").click();
  await page.getByText("Backup restored").waitFor();
  const restored = await download(page);
  assert.deepEqual(restored.problems, first.problems);
  assert.deepEqual(restored.observations, first.observations);
  console.log(
    "Export, invalid backup, cancel and confirmed full restore passed",
  );
  return first;
}

try {
  const manifest = JSON.parse(
    await readFile(join(dist, "manifest.json"), "utf8"),
  );
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, [
    "activeTab",
    "storage",
    "scripting",
    "alarms",
  ]);
  assert.deepEqual(manifest.optional_permissions, ["nativeMessaging"]);
  assert.deepEqual(manifest.optional_host_permissions, [
    "https://leetcode.com/*",
    "https://neetcode.io/*",
  ]);
  assert.equal(manifest.background.service_worker, "worker.js");
  for (const key of ["host_permissions", "content_scripts"])
    assert.equal(manifest[key], undefined);
  const session = await launch();
  await capture(session);
  const original = await testDashboard(session);
  await context.close();
  const { page, base } = await launch();
  await page.goto(base + "dashboard.html");
  const reopened = await download(page);
  assert.deepEqual(reopened.observations, original.observations);
  assert.deepEqual(reopened.problems, original.problems);
  await button(page, "GitHub sync").click();
  await button(page, "Connect NeetCode").waitFor();
  await button(page, "Connect LeetCode").waitFor();
  await shot(page, "sync");
  const initial = await page.evaluate(async () => ({
    permissions: await chrome.permissions.getAll(),
    scripts: await chrome.scripting.getRegisteredContentScripts(),
    alarms: await chrome.alarms.getAll(),
    settings: await chrome.storage.local.get(),
  }));
  assert.deepEqual(initial.permissions.origins, []);
  assert(!initial.permissions.permissions.includes("nativeMessaging"));
  assert.deepEqual(initial.scripts, []);
  assert.deepEqual(initial.alarms, []);
  assert.deepEqual(initial.settings, {});
  await button(page, "Close").click();
  await button(page, "Add problem").click();
  await page
    .getByLabel("LeetCode or NeetCode problem URL")
    .fill("https://neetcode.io/problems/two-sum/history?submissionIndex=10");
  await button(page, "Continue").click();
  await page.getByRole("heading", { name: "Add to review" }).waitFor();
  await page.getByText("Easy", { exact: true }).first().click();
  await page.getByText("Independent", { exact: true }).click();
  await button(page, "Save assessment").click();
  await button(page, "All").click();
  await page.locator(".row").nth(1).waitFor();
  await shot(page, "both");
  const filter = page.getByLabel("Filter by site");
  for (const site of ["LeetCode", "NeetCode"]) {
    await filter.selectOption(site);
    assert.equal(await page.locator(".row").count(), 1);
    assert.equal(await page.locator(".row .site").innerText(), site);
    assert.equal(
      await page.locator(".row a").getAttribute("href"),
      site === "NeetCode"
        ? "https://neetcode.io/problems/two-sum"
        : "https://leetcode.com/problems/two-sum/",
    );
    await button(page, "History for Two Sum").click();
    await page.locator(".history li").first().waitFor();
    assert.equal(await page.locator(".history li").count(), 1);
    await button(page, "Close").click();
  }
  const both = await download(page);
  assert.equal(both.version, 2);
  assert.equal(both.problems.length, 2);
  console.log(
    "Sync off by default, both providers, independent histories and filters passed",
  );
  assert.deepEqual(errors, []);
  console.log("Persistence after Chromium restart passed");
} finally {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
}
