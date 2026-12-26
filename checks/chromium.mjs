import { chromium } from "playwright";
import { resolve, join } from "node:path";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { popupEvaluator, until } from "./popup.mjs";

const profile = await mkdtemp(join(tmpdir(), "revisit-chromium-"));
const dist = resolve("dist");
const errors = [];
let context;
async function launch() {
  context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: true,
    args: [
      "--host-resolver-rules=MAP * ~NOTFOUND",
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
  await context.route(/^https?:/, (route) => route.abort());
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
  const evaluate = await popupEvaluator(cdp, base);
  const title = await until(() =>
    evaluate('document.querySelector("h2")?.textContent'),
  );
  assert.equal(title, "Two Sum");
  assert.equal(
    await evaluate('document.querySelector(".assessment .video-alternate")?.href'),
    "https://www.youtube.com/results?search_query=LeetCode+two+sum+solution",
  );
  assert.equal(
    await evaluate('document.querySelector(".assessment .video-help")?.innerText.trim()'),
    "Stuck?",
  );
  assert.equal(
    await evaluate('document.querySelector(".assessment .video-help")?.href'),
    "https://www.youtube.com/watch?v=KLlXCFG5TnA",
  );
  assert.equal(
    await evaluate('document.querySelector("footer a")?.href'),
    "https://www.ordinaryinfinity.com/",
  );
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
async function download(page, action = "Export JSON") {
  await button(page, "Backup").click();
  const result = page.waitForEvent("download");
  await button(page, action).click();
  const file = await result;
  const data = JSON.parse(await readFile(await file.path(), "utf8"));
  await button(page, "Cancel").click();
  return data;
}

async function testUnrated(page, assessed) {
  const exportPlans = async () =>
    (await download(page, "Export unrated plans")).plans;
  const upload = (plans) =>
    page.locator(".backups input[type=file]").setInputFiles({
      name: "unrated.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ ...source, plans })),
    });
  const source = await download(page, "Export unrated plans");
  assert.equal(source.format, "revisit-unrated");
  assert.deepEqual(source.plans, []);
  const plan = {
    slug: "custom-problem",
    title: "Edited title",
    solvedOn: "2024-01-21",
    leetcodeDifficulty: null,
    primaryPattern: "",
    nextReviewDate: "2025-02-01",
  };
  const batch = [plan, { ...plan, slug: "two-sum" }];
  await button(page, "Backup").click();
  await upload(batch);
  await page.getByText(/1 new · 1 already listed/).waitFor();
  assert.equal(await button(page, "Replace library").count(), 0);
  await button(page, "Cancel").click();
  assert.deepEqual(await exportPlans(), []);

  await button(page, "Backup").click();
  await upload(batch);
  await button(page, "Add missing plans").waitFor();
  await upload([plan, { ...plan, slug: "bad", assistance: "INDEPENDENT" }]);
  await page.getByText(/Invalid or unsupported Unrated/).waitFor();
  assert(await button(page, "Add missing plans").isDisabled());
  await upload(batch);
  await button(page, "Add missing plans").click();
  await page.getByText("Added 1 unrated · 1 already listed").waitFor();
  await page.reload();
  assert.deepEqual(await exportPlans(), [plan]);
  await button(page, "Backup").click();
  await upload([{ ...plan, title: "Must not replace" }]);
  await page.getByText(/0 new · 1 already listed/).waitFor();
  assert(await button(page, "Add missing plans").isDisabled());
  await button(page, "Cancel").click();
  assert.deepEqual(await exportPlans(), [plan]);
  console.log(
    "Unrated preview, cancel, invalid file, add-only restore, reload and duplicate rejection passed",
  );

  await button(page, "Import past solves").click();
  const links = Array.from(
    { length: 150 },
    (_, i) => `https://leetcode.com/problems/fixture-${i}/`,
  );
  links.push(
    "https://leetcode.com/problems/fixture-1/ 2024-03-05",
    "https://leetcode.com/problems/two-sum/",
    "https://leetcode.com/problems/custom-problem/",
    "https://leetcode.com/problems/invalid-date/ 2025-02-29",
  );
  await page.getByLabel("Problem links").fill(links.join("\n"));
  await button(page, "Preview problems").click();
  await page
    .getByText(/2 already listed · 1 repeats · 1 invalid lines/)
    .waitFor();
  assert.equal(await page.locator(".candidate").count(), 150);
  await button(page, "Clear selection").click();
  assert(await button(page, "Add 0 unrated problems").isDisabled());
  await button(page, "Select all").click();
  await page
    .getByLabel("First review for LeetCode Fixture 0", { exact: true })
    .fill("2098-02-01");
  await page.getByLabel("30+ days or undated").fill("2097-01-01");
  await button(page, "Add 150 unrated problems").click();
  await page.getByText("Added 150 unrated · 0 already listed").waitFor();
  await button(page, "All").click();
  const row = page
    .locator(".row")
    .filter({
      has: page.getByRole("link", { name: "Fixture 0", exact: true }),
    });
  await row.getByText("Edit plan").click();
  await page.getByLabel("Title", { exact: true }).fill("Edited fixture");
  await page.getByLabel("First review", { exact: true }).fill("2098-04-06");
  await button(page, "Save plan").click();
  await page.getByText("First review updated").waitFor();
  await button(page, "Edit labels for Edited fixture").click();
  await page.getByLabel("Primary pattern").fill("Graphs");
  await page.getByLabel("LeetCode difficulty").selectOption("Hard");
  await button(page,"Save labels").click();
  await page.getByText("Problem labels saved").waitFor();
  const stored = await exportPlans();
  assert.equal(stored[1].primaryPattern, "Graphs");
  assert.equal(stored[1].leetcodeDifficulty, "Hard");
  assert.equal(stored.length, 151);
  assert.deepEqual(stored[0], plan);
  assert.equal(stored[1].title, "Edited fixture");
  assert.equal(stored[1].nextReviewDate, "2098-04-06");
  assert.equal(stored[2].solvedOn, "2024-03-05");
  assert.equal(stored[2].nextReviewDate, "2097-01-01");
  const result = await download(page);
  assert.deepEqual(result.problems, assessed.problems);
  assert.deepEqual(result.observations, assessed.observations);
  console.log(
    "150 plans, selection, deduplication and edits without assessments passed",
  );
}

async function checkCredit(page) {
  const link = page.getByRole("contentinfo").getByRole("link", {
    name: "By Ordinary Infinity",
    exact: true,
  });
  await link.waitFor();
  assert.equal(
    await link.getAttribute("href"),
    "https://www.ordinaryinfinity.com/",
  );
  assert.equal(await link.getAttribute("target"), "_blank");
  assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
  const mark = link.locator("img");
  assert.equal(await mark.getAttribute("src"), "ordinary-infinity.svg");
  await mark.evaluate((img) => img.decode());
  assert(
    await link.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
  );
}

async function testDashboard({ page, base }) {
  await page.goto(base + "dashboard.html");
  await page.getByText("All caught up").waitFor();
  await checkCredit(page);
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
  await checkCredit(popup);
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
  await popup.evaluate(() => document.fonts.ready);
  await checkCredit(popup);
  assert(
    await popup.evaluate(() => document.documentElement.scrollHeight <= innerHeight),
  );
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
  assert.equal(manifest.background.service_worker, "background.js");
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
      await page.locator(".row .title-link").getAttribute("href"),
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
  await filter.selectOption("LeetCode");
  await button(page,"Edit labels for Two Sum").click();
  await page.getByLabel("Primary pattern").fill("Custom approach");
  await page.getByLabel("LeetCode difficulty").selectOption("Medium");
  await button(page, "Save labels").click();
  await page.getByText("Problem labels saved").waitFor();
  const edited = await download(page);
  assert.deepEqual(edited.observations,both.observations);
  assert.deepEqual(edited.problems,both.problems.map(p=>p.slug==="two-sum"?{...p,primaryPattern:"Custom approach",leetcodeDifficulty:"Medium"}:p));
  await testUnrated(page, edited);
  assert.deepEqual(errors, []);
  console.log("Persistence after Chromium restart passed");
} finally {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
}
