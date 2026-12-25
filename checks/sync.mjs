// Run the production worker against offline pages and a fake native port in a
// disposable extension copy. No request is ever sent to a local Git helper.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdtemp, cp, readFile, writeFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
const dir = await mkdtemp(join(tmpdir(), "revisit-sync-"));
const dist = join(dir, "extension");
const now = new Date();
const day = now.toISOString().slice(0, 10);
const year = now.getUTCFullYear();
const traffic = [];
function bridge() {
  const event = () => {
    const listeners = new Set();
    return {
      addListener: (f) => listeners.add(f),
      removeListener: (f) => listeners.delete(f),
      send: (v) => listeners.forEach((f) => f(v)),
    };
  };
  // Register the browser's new target before routing its first request.
  // The default resolver remains disabled even if an offline route fails.
  const create = chrome.tabs.create.bind(chrome.tabs);
  chrome.tabs.create = async ({ url, active }) => {
    const tab = await create({ url: "about:blank", active });
    await new Promise((r) => setTimeout(r, 400));
    return chrome.tabs.update(tab.id, { url });
  };
  const synced = new Set();
  const targets = { leetcode: "public", neetcode: "private" };
  globalThis.mockActions = [];
  chrome.runtime.connectNative = () => {
    const onMessage = event();
    let site, added;
    return {
      onMessage,
      onDisconnect: event(),
      disconnect() {},
      postMessage(msg) {
        globalThis.mockActions.push(msg.action);
        let response = { ok: true };
        if (msg.action === "info") {
          Object.assign(response, {
            account: "student",
            repo: "student/" + msg.site,
            timezone: "UTC",
            visibility: targets[msg.site],
          });
        } else if (msg.action === "scan") {
          site = msg.site;
          added = 0;
          response.since = 0;
          response.visibility = targets[site];
          if (msg.identity.visibility !== targets[site])
            response = { ok: false, error: "Unexpected target visibility" };
        } else if (msg.action === "plan") {
          if (
            msg.rows.length !== 1 ||
            msg.rows[0]?.status !== "Accepted" ||
            msg.rows[0]?.site !== site ||
            "code" in msg.rows[0]
          )
            response = { ok: false, error: "Bad metadata" };
          else response.indexes = synced.has(site) ? [] : [0];
        } else if (msg.action === "batch") {
          if (msg.codes[0] !== "example solution")
            response = { ok: false, error: "Bad code" };
          added++;
        } else if (msg.action === "publish") {
          synced.add(site);
          Object.assign(response, { added, total: 1, skipped: 1 - added });
        }
        queueMicrotask(() => onMessage.send(response));
      },
    };
  };
  // Host grants are pre-approved only in this test copy.
  chrome.permissions.remove = async () => true;
}
let context;
try {
  await cp(resolve("dist"), dist, { recursive: true });
  const file = join(dist, "manifest.json");
  const manifest = JSON.parse(await readFile(file, "utf8"));
  manifest.host_permissions = manifest.optional_host_permissions;
  manifest.permissions.push(...manifest.optional_permissions);
  delete manifest.optional_host_permissions;
  delete manifest.optional_permissions;
  await writeFile(file, JSON.stringify(manifest));
  const worker = join(dist, "worker.js");
  await writeFile(
    worker,
    "(" + bridge.toString() + ")();\n" + (await readFile(worker, "utf8")),
  );
  context = await chromium.launchPersistentContext(join(dir, "profile"), {
    channel: "chromium",
    headless: true,
    args: [
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "--disable-extensions-except=" + dist,
      "--load-extension=" + dist,
    ],
  });
  context.setDefaultTimeout(9000);
  const page = context.pages()[0];
  async function waitForState(test) {
    for (let i = 0; i < 80; i++) {
      if (await page.evaluate(test)) return;
      await new Promise((r) => setTimeout(r, 75));
    }
    throw new Error("Expected extension state: " + test.toString());
  }
  const sw =
    context.serviceWorkers()[0] ||
    (await context.waitForEvent("serviceworker"));
  await context.route(/^https?:/, (route) => {
    const url = new URL(route.request().url());
    traffic.push(url.href);
    const send = (body) => route.fulfill({ contentType: "text/html", body });
    if (url.pathname === "/u/student/")
      return send(
        '<a href="/u/student/">student</a> <a href="/edit">Edit Profile</a>',
      );
    if (url.pathname === "/api/submissions/")
      return route.fulfill({
        json: {
          has_next: false,
          submissions_dump: [
            {
              id: 2,
              status_display: "Wrong Answer",
              timestamp: Math.floor(+now / 1000),
            },
            {
              id: 1,
              url: "/submissions/detail/1/",
              title: "Two Sum",
              title_slug: "two-sum",
              status_display: "Accepted",
              status: 10,
              lang: "cpp",
              timestamp: Math.floor(+now / 1000),
              code: "example solution",
            },
          ],
        },
      });
    if (url.pathname === "/user/student")
      return send(
        `<a href="/edit">Edit Profile</a> @student <div>2 submissions in ${year}</div><a aria-label="2 submissions" href="/activity/${day}">2</a><button aria-label="Year: ${year}">Year</button><p role="option">${year}</p>`,
      );
    if (url.pathname === "/activity/" + day)
      return send(
        `UTC<table><tbody>${["Accepted", "Wrong Answer"].map((status, i) => `<tr><td><a href="/problems/two-sum/history?submissionIndex=${i}">Two Sum</a></td><td>-</td><td>${status}</td><td>Python</td><td>0</td><td>0</td><td>12:01 AM</td></tr>`).join("")}</tbody></table>`,
      );
    if (url.pathname === "/problems/two-sum/history")
      return send("<h2>Accepted</h2><pre><code>example solution</code></pre>");
    return send("<h2>Practice</h2>");
  });
  await page.goto(new URL("dashboard.html", sw.url()).href);
  const button = (root, name) =>
    root.getByRole("button", { name, exact: true });
  await button(page, "GitHub sync").click();
  const nc = page.locator("site-sync[site=neetcode]");
  const lc = page.locator("site-sync[site=leetcode]");
  const pick = (root) => root.getByLabel("Required repository visibility");
  const actions = () => sw.evaluate(() => globalThis.mockActions);
  const legacy = {
    identity: {
      site: "neetcode",
      account: "learner",
      repo: "student/legacy",
      timezone: "UTC",
    },
    days: 42,
    repeat: "interval",
    auto: false,
    revision: "existing",
  };
  await page.evaluate(
    (neetcode) => chrome.storage.local.set({ neetcode }),
    legacy,
  );
  await nc.getByText(/Legacy connection/).waitFor();
  await pick(lc).selectOption("public");
  await pick(lc).selectOption("private");
  assert.deepEqual(
    await page.evaluate(
      async () => (await chrome.storage.local.get("neetcode")).neetcode,
    ),
    legacy,
  );
  assert.deepEqual(await actions(), []);
  await button(nc, "Disconnect").click();
  await button(nc, "Connect NeetCode").waitFor();
  assert.equal(await pick(nc).inputValue(), "private");
  assert.equal(await pick(lc).inputValue(), "private");
  await pick(nc).selectOption("public");
  assert(await button(nc, "Connect NeetCode").isDisabled());
  await nc.getByRole("checkbox").check();
  await pick(nc).selectOption("private");
  assert.deepEqual(await actions(), []);
  assert.equal(traffic.length, 0);
  await button(nc, "Connect NeetCode").click();
  await nc.getByLabel("Sync mode").waitFor();
  await nc
    .getByText("Verified at connection · private", { exact: false })
    .waitFor();
  assert.deepEqual(await actions(), ["info"]);
  assert.equal(traffic.length, 0);
  assert.equal(
    await nc.getByLabel("Days between synced solves").inputValue(),
    "30",
  );
  await nc.getByLabel("Days between synced solves").fill("365");
  await button(nc, "Save NeetCode settings").click();
  await button(nc, "Scan all history").click();
  await button(nc, "Import history").click();
  await nc.getByText(/1 added/).waitFor();
  assert(!traffic.some((url) => url.startsWith("https://leetcode.com")));
  assert.equal(
    await page.evaluate(
      async () => (await chrome.storage.local.get("neetcode")).neetcode.days,
    ),
    365,
  );
  assert.equal(
    await page.evaluate(
      async () => (await chrome.scripting.getRegisteredContentScripts()).length,
    ),
    0,
  );
  const otherSettings = () =>
    page.evaluate(
      async () => (await chrome.storage.local.get("neetcode")).neetcode,
    );
  const prior = await otherSettings();
  const previousActions = await actions();
  await button(lc, "Connect LeetCode").click();
  await lc.getByText("student/leetcode is public", { exact: false }).waitFor();
  assert.equal(await lc.getByLabel("Sync mode").count(), 0);
  await pick(lc).selectOption("public");
  assert(await button(lc, "Connect LeetCode").isDisabled());
  await lc.getByRole("checkbox").check();
  assert.deepEqual(await actions(), [...previousActions, "info"]);
  await button(lc, "Connect LeetCode").click();
  await lc
    .getByText("Verified at connection · public", { exact: false })
    .waitFor();
  assert.equal(await lc.getByLabel("Sync mode").inputValue(), "manual");
  assert.deepEqual(await actions(), [...previousActions, "info", "info"]);
  assert.deepEqual(await otherSettings(), prior);
  console.log(
    "Private default, mismatched visibility blocked, public consent, manual pairing and preserved second site passed",
  );
  await lc.getByLabel("Sync mode").selectOption("auto");
  await lc.getByLabel("Accepted solutions").selectOption("all");
  await button(lc, "Save LeetCode settings").click();
  await lc.getByText(/1 added/).waitFor();
  assert.deepEqual(
    await page.evaluate(async () =>
      (await chrome.scripting.getRegisteredContentScripts()).map((s) => s.id),
    ),
    ["revisit-leetcode"],
  );
  const problem = await context.newPage();
  await problem.goto("https://leetcode.com/problems/two-sum/");
  await problem.evaluate(() => {
    const el = document.createElement("b");
    el.textContent = "Accepted";
    document.body.append(el);
  });
  await lc.getByText(/0 added/).waitFor();
  await problem.close();
  await page.bringToFront();
  if (process.env.REVISIT_SCREENSHOTS)
    await page.screenshot({
      path: join(process.env.REVISIT_SCREENSHOTS, "paired.png"),
    });
  await button(lc, "Disconnect").click();
  await button(lc, "Connect LeetCode").waitFor();
  await waitForState(
    async () =>
      (await chrome.scripting.getRegisteredContentScripts()).length === 0 &&
      (await chrome.alarms.getAll()).length === 0,
  );
  assert.equal(await nc.getByLabel("Sync mode").inputValue(), "manual");
  await nc.getByLabel("Sync mode").selectOption("auto");
  await nc.getByLabel("Accepted solutions").selectOption("first");
  await button(nc, "Save NeetCode settings").click();
  await nc.getByText(/0 added/).waitFor();
  const spa = await context.newPage();
  await spa.goto("https://neetcode.io/practice");
  await spa.evaluate(() => history.pushState({}, "", "/problems/two-sum"));
  await waitForState(async () => {
    const [tab] = await chrome.tabs.query({
      url: "https://neetcode.io/problems/two-sum",
    });
    if (!tab) return false;
    const [check] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => !!globalThis.revisitWatching,
    });
    return check.result;
  });
  await spa.evaluate(() => {
    const node = document.createElement("h2");
    node.textContent = "Accepted";
    document.body.append(node);
  });
  await waitForState(
    async () => !!(await chrome.alarms.get("followup-neetcode")),
  );
  await nc.getByText(/Checking accepted solutions/).waitFor();
  await nc.getByText(/0 added/).waitFor();
  await spa.close();
  await button(nc, "Disconnect").click();
  await button(nc, "Connect NeetCode").waitFor();
  assert.equal(context.pages().length, 1);
  console.log(
    "Offline history, both automatic signals, same-tab navigation, repeat settings, isolation and disconnect passed",
  );
} catch (error) {
  const page = context?.pages()[0];
  console.error(await page?.locator("body").innerText(), traffic);
  throw error;
} finally {
  await context?.close();
  await rm(dir, { recursive: true, force: true });
}
