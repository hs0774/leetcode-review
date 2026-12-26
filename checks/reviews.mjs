// Offline extension smoke test. Only the disposable copy gets pre-granted hosts.
// Exercise real content scripts, storage, action popups and tab navigation.
import { chromium } from "playwright";
import { strict as assert } from "node:assert";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { popupEvaluator, until } from "./popup.mjs";

const dir = await mkdtemp(join(tmpdir(), "revisit-reviews-"));
const dist = join(dir, "extension");
const lc = "https://leetcode.com/problems/";
const nc = "https://neetcode.io/problems/";
const alarm = "revisit-daily-review";
const button = (page, name) => page.getByRole("button", { name, exact: true });

// Capture the real alarm listener, then deliver synthetic events with a local
// wall clock. No waiting for tomorrow or changing the system clock.
function hook() {
  const register = chrome.alarms.onAlarm.addListener.bind(
    chrome.alarms.onAlarm,
  );
  const listeners = [];
  chrome.alarms.onAlarm.addListener = (listener) => {
    listeners.push(listener);
    register(listener);
  };
  const RealDate = Date;
  globalThis.fireReview = (name, time, delay) => {
    const now = new RealDate();
    now.setHours(...time.split(":").map(Number), 0, 0);
    const scheduledTime = now.getTime();
    globalThis.Date = class extends RealDate {
      constructor(...args) {
        if (args.length) super(...args);
        else super(scheduledTime + delay);
      }
    };
    for (const listener of listeners) listener({ name, scheduledTime });
  };
  globalThis.nativeCalls = 0;
  chrome.runtime.connectNative = () => {
    globalThis.nativeCalls++;
    throw new Error("Offline test");
  };
}

let context;
try {
  await cp("dist", dist, { recursive: true });
  const manifestPath = join(dist, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.host_permissions = manifest.optional_host_permissions;
  delete manifest.optional_host_permissions;
  await writeFile(manifestPath, JSON.stringify(manifest));
  await writeFile(join(dist, "fixture.js"), "(" + hook.toString() + ")();");
  const entry = join(dist, "background.js");
  await writeFile(
    entry,
    'import "./fixture.js";\n' + (await readFile(entry, "utf8")),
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
  context.setDefaultTimeout(6000);
  const errors = [];
  context.on("weberror", (error) => errors.push(error.error().message));
  const videoRequests = [];
  const youtube = "https://www.youtube.com/";
  const twoSumVideo = youtube + "watch?v=KLlXCFG5TnA";
  await context.route(/^https?:/, (route) => {
    const url = route.request().url();
    if (url.startsWith(youtube)) {
      videoRequests.push(url);
      return route.fulfill({contentType: "text/html", body: "Offline video fixture"});
    }
    if (!url.startsWith(lc) && !url.startsWith(nc)) return route.abort();
    return route.fulfill({
      contentType: "text/html",
      body: '<button>Run</button><button data-e2e-locator="console-submit-button"><span>Submit</span></button><button aria-label="Submit solution">Check</button>',
    });
  });
  const sw =
    context.serviceWorkers()[0] ||
    (await context.waitForEvent("serviceworker"));
  const base = new URL("/", sw.url()).href;
  const cdp = await context.browser().newBrowserCDPSession();
  const dashboard = context.pages()[0];
  await dashboard.goto(base + "dashboard.html");
  const plan = () =>
    dashboard.evaluate(
      async () =>
        (await chrome.storage.local.get("revisitReviewPlan")).revisitReviewPlan,
    );
  const history = () =>
    dashboard.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open("revisit");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      const data = await Promise.all(
        ["problems", "observations"].map(
          (store) =>
            new Promise((resolve, reject) => {
              const query = db.transaction(store).objectStore(store).getAll();
              query.onerror = () => reject(query.error);
              query.onsuccess = () => resolve(query.result);
            }),
        ),
      );
      db.close();
      return data;
    });
  const popup = async () => {
    const evaluate = await popupEvaluator(cdp, base);
    await until(() => evaluate('!!document.querySelector(".assessment")'));
    return evaluate;
  };
  const popupPresent = async () =>
    (await cdp.send("Target.getTargets")).targetInfos.some(
      (t) => t.url === base + "popup.html",
    );
  const closed = () => until(async () => !(await popupPresent()));
  const dismiss = async (evaluate) => {
    await evaluate("setTimeout(() => window.close(), 25); true");
    await closed();
  };
  const options = async (page = dashboard) => {
    await page.bringToFront();
    await button(page, "Review options").click();
    await page.getByLabel("Local time").waitFor();
  };
  const toggle = (site) => button(dashboard, "After Submit on " + site);
  const scripts = () =>
    dashboard.evaluate(async () =>
      (await chrome.scripting.getRegisteredContentScripts())
        .map((s) => s.id)
        .sort(),
    );
  const fixture = await context.newPage();
  await fixture.goto(lc + "two-sum/");
  assert.deepEqual(await scripts(), []);
  await options();
  assert.equal(await toggle("LeetCode").getAttribute("aria-pressed"), "false");
  assert.equal(await toggle("NeetCode").getAttribute("aria-pressed"), "false");
  assert.equal(
    await dashboard.getByLabel("Automatically open").inputValue(),
    "off",
  );
  // Only the browser permission dialog is simulated. Keep both host grants
  // even after disable to prove that the switch controls script registration.
  await dashboard.evaluate(() => {
    chrome.permissions.request = async () => false;
    chrome.permissions.remove = async () => true;
  });
  await toggle("LeetCode").click();
  await dashboard.getByText(/Site access declined/).waitFor();
  assert.deepEqual(await scripts(), []);
  await dashboard.evaluate(() => {
    chrome.permissions.request = async () => true;
  });
  for (const [site, url, selector] of [
    ["LeetCode", lc + "two-sum/", "button span"],
    ["NeetCode", nc + "merge-sorted-lists", "button[aria-label]"],
  ]) {
    if (fixture.url() !== url) await fixture.goto(url);
    await dashboard.bringToFront();
    await toggle(site).click();
    const id = "review-prompt-" + site.toLowerCase();
    await until(async () => (await scripts()).includes(id));
    await dashboard.locator("[aria-pressed=true].outline").waitFor();
    await fixture.bringToFront();
    await fixture.getByText("Run").click();
    await fixture.locator(selector).evaluate((e) => e.click());
    await wait(800);
    assert.equal(await popupPresent(), false);
    await fixture.locator(selector).click();
    const evaluate = await popup();
    assert.equal(
      await evaluate(
        'document.querySelector(".assessment .site").innerText.toLowerCase()',
      ),
      site.toLowerCase(),
    );
    await evaluate('document.querySelector("[value=HARD]").click()');
    await dismiss(evaluate);
    assert.deepEqual(await history(), [[], []]);
    await dashboard.bringToFront();
    await toggle(site).click();
    await until(async () => !(await scripts()).includes(id));
    await fixture.bringToFront();
    await fixture.locator(selector).click();
    await wait(800);
    assert.equal(await popupPresent(), false);
  }
  await fixture.close();
  await button(dashboard, "Close").click();
  assert.deepEqual(await scripts(), []);
  assert.deepEqual(await history(), [[], []]);
  console.log(
    "Both opt-in Submit prompts, denial, Run, synthetic click, dismissal and disable passed",
  );
  const local = (n) => {
    const date = new Date();
    date.setDate(date.getDate() + n);
    date.setHours(12, 0, 0, 0);
    return date;
  };
  const day = local(0).toLocaleDateString("sv-SE");
  // Create a real, due assessment through the UI. Only this page's clock changes.
  await dashboard.clock.setFixedTime(local(-1));
  await dashboard.reload();
  await button(dashboard, "Add problem").click();
  await dashboard
    .getByLabel("LeetCode or NeetCode problem URL")
    .fill(lc + "two-sum/");
  await button(dashboard, "Continue").click();
  await dashboard
    .locator(".userDifficulty")
    .getByText("Hard", { exact: true })
    .click();
  await dashboard.getByText("Needed solution", { exact: true }).click();
  await button(dashboard, "Save assessment").click();
  await dashboard.getByText(/Saved · Next review/).waitFor();
  await dashboard.clock.setFixedTime(local(0));
  await dashboard.reload();
  await button(dashboard, "Import past solves").click();
  await dashboard
    .getByLabel("Problem links")
    .fill(
      [
        nc + "merge-sorted-lists",
        lc + "three-sum/",
        lc + "zigzag/",
        lc + "future/ " + day,
        lc + "two-sum/",
      ].join("\n"),
    );
  await button(dashboard, "Preview problems").click();
  await button(dashboard, "Add 4 unrated problems").click();
  await dashboard.getByText(/Added 4 unrated/).waitFor();
  const before = await history();
  const initial = (await plan()).unrated;
  assert.equal(before[0][0].nextReviewDate, day);
  assert.equal(initial.filter((i) => i.nextReviewDate === day).length, 3);
  assert.equal(
    initial.find((i) => i.slug === "future").nextReviewDate,
    local(7).toLocaleDateString("sv-SE"),
  );

  const show = async (topic, level) => {
    await options();
    for (const [label, key, value] of [
      ["Show topic", "showTopic", topic],
      ["Show problem difficulty", "showDifficulty", level],
    ]) {
      const control = dashboard.getByLabel(label, { exact: true });
      await control.setChecked(value);
      await until(async () => !!(await plan())[key] === value);
    }
    await button(dashboard, "Close").click();
  };
  const checkLabels = async (topic, level) => {
    const row = dashboard.locator(".row").filter({ hasText: "Two Sum" });
    await row.waitFor();
    assert.deepEqual(
      await row.locator(".topic-hint").allTextContents(),
      topic ? ["Arrays & Hashing"] : [],
    );
    assert.deepEqual(
      await row.locator(".level-hint").allTextContents(),
      level ? ["Easy"] : [],
    );
  };
  const shot = async (name) => {
    if (process.env.REVISIT_SCREENSHOTS)
      await dashboard.screenshot({
        path: join(process.env.REVISIT_SCREENSHOTS, name + ".png"),
      });
  };
  await checkLabels(false, false);
  const live = await context.newPage();
  await live.goto(base + "dashboard.html");
  await live
    .locator(".row")
    .filter({ hasText: "Two Sum" })
    .getByText("Record review")
    .click();
  await live.locator(".assessment .userDifficulty").getByText("Okay").click();
  assert.equal(
    await live
      .locator(".assessment .topic-hint, .assessment .level-hint")
      .count(),
    0,
  );
  await show(true, false);
  await live.locator(".assessment .topic-hint").waitFor();
  await checkLabels(true, false);
  await show(false, true);
  await checkLabels(false, true);
  await live.locator(".assessment .level-hint").waitFor();
  assert.equal(await live.locator(".assessment .topic-hint").count(), 0);
  assert(await live.locator('.assessment input[value="OKAY"]').isChecked());
  await live.close();
  await show(false, false);
  await checkLabels(false, false);
  await button(dashboard, "Topics").click();
  await dashboard.locator(".topic-card").first().waitFor();
  await shot("topics");
  await dashboard.setViewportSize({ width: 390, height: 780 });
  await dashboard.locator(".topics").evaluate((el) =>
    document.fonts.ready.then(() => {
      if (el.scrollWidth > el.clientWidth)
        throw new Error("Topic picker overflow");
    }),
  );
  await dashboard.setViewportSize({ width: 1280, height: 720 });
  await dashboard
    .locator(".topic-card")
    .filter({ hasText: "Linked List" })
    .click();
  assert.equal(await dashboard.locator(".row").count(), 1);
  assert.equal(await dashboard.locator(".row .site").innerText(), "NeetCode");
  assert.equal(await dashboard.locator(".row .topic-hint").count(), 0);
  await dashboard.getByLabel("Filter by site").selectOption("LeetCode");
  await dashboard.getByText("No matching problems").waitFor();
  await button(dashboard, "Clear topic filter").click();
  await dashboard.getByLabel("Filter by site").selectOption("All sites");
  assert.equal(await dashboard.locator(".row").count(), 4);
  await show(true, true);
  await dashboard.reload();
  await checkLabels(true, true);
  await shot("review-hints");
  await options();
  await shot("display");
  await button(dashboard, "Close").click();
  assert.deepEqual(await history(), before);
  assert.deepEqual((await plan()).unrated, initial);
  console.log(
    "Independent review hints, cold defaults, saved preferences and topic plus site filters passed",
  );
  const video = (name) => dashboard.locator(".row").filter({ hasText: name }).locator(".video-help");
  const twoSum = video("Two Sum");
  const firstPlan = await plan();
  assert.deepEqual(videoRequests, []);
  assert.equal((await twoSum.innerText()).trim(), "Stuck?");
  assert.match(await twoSum.getAttribute("aria-description"), /Watch NeetCode/);
  assert.equal(await twoSum.getAttribute("href"), twoSumVideo);
  assert.equal(await twoSum.getAttribute("rel"), "noopener noreferrer");
  assert.equal((await video("Zigzag").innerText()).trim(), "Stuck?");
  assert.match(await video("Zigzag").getAttribute("aria-description"), /Search YouTube/);
  const search = youtube + "results?search_query=LeetCode+zigzag+solution+NeetCode";
  const searchTab = context.waitForEvent("page");
  await video("Zigzag").click();
  const results = await searchTab;
  await results.waitForURL(search);
  assert.deepEqual(videoRequests, [search]);
  await results.close();
  await dashboard.bringToFront();
  assert.deepEqual(await plan(), firstPlan);

  const teacher = (page) => page.getByRole("combobox", { name: "Video help" });
  const instructor = (page) => page.getByLabel("Instructor or channel");
  const choose = async (choice) => {
    await options();
    const custom = typeof choice === "object";
    await teacher(dashboard).selectOption(custom ? "instructor" : choice);
    if (custom) await instructor(dashboard).fill(choice.instructor);
    await button(dashboard, "Save video settings").click();
    await dashboard.locator(".video-settings [role=status]").filter({ hasText: "Saved" }).waitFor();
    await button(dashboard, "Close").click();
    assert.deepEqual((await plan()).videoChoice ?? "neetcode", choice);
  };
  const greg = { instructor: "Greg Hogg" };
  const tuf = { instructor: "take U forward" };
  const twoRow = dashboard.locator(".row").filter({ hasText: "Two Sum" });
  const allLink = twoRow.getByRole("link", { name: "All videos", exact: true });
  const compareUrl = youtube + "results?search_query=LeetCode+two+sum+solution";
  const gregUrl = youtube + "watch?v=aRE7Nxb3Qfs";
  const tufUrl = youtube + "results?search_query=LeetCode+two+sum+solution+take+U+forward";
  const staleOptions = await context.newPage();
  await staleOptions.goto(base + "dashboard.html");
  await options(staleOptions);
  assert.equal(await teacher(staleOptions).inputValue(), "neetcode");
  await teacher(staleOptions).selectOption("instructor");
  await instructor(staleOptions).fill("   ");
  await button(staleOptions, "Save video settings").click();
  await staleOptions.getByText(/Enter an instructor name/).waitFor();
  await instructor(staleOptions).fill("Unsaved Teacher");
  assert.deepEqual(await plan(), firstPlan);
  await choose(greg);
  await button(staleOptions, "Save video settings").click();
  await staleOptions.getByText(/Video preference changed/).waitFor();
  await staleOptions.close();
  await dashboard.reload();
  assert.equal(await twoSum.getAttribute("href"), gregUrl);
  assert.match(await twoSum.getAttribute("aria-description"), /Watch Greg Hogg/);
  assert.equal(await video("Zigzag").getAttribute("href"), youtube + "results?search_query=LeetCode+zigzag+solution+Greg+Hogg");
  assert.equal(await video("Merge Sorted Lists").getAttribute("href"), youtube + "results?search_query=LeetCode+merge+two+sorted+lists+solution+Greg+Hogg");
  assert.equal(await allLink.getAttribute("rel"), "noopener noreferrer");
  assert.deepEqual(videoRequests, [search]);
  const directTab = context.waitForEvent("page");
  await twoSum.click();
  const direct = await directTab;
  await direct.waitForURL(gregUrl);
  assert.equal(context.pages().length, 2);
  assert.deepEqual(videoRequests, [search, gregUrl]);
  await direct.close();
  await dashboard.bringToFront();
  const compareTab = context.waitForEvent("page");
  await allLink.click();
  const comparison = await compareTab;
  await comparison.waitForURL(compareUrl);
  assert.equal(context.pages().length, 2);
  assert.deepEqual(videoRequests, [search, gregUrl, compareUrl]);
  await comparison.close();
  assert.deepEqual(await plan(), { ...firstPlan, videoChoice: greg });
  await options();
  assert.equal(await teacher(dashboard).inputValue(), "instructor");
  assert.equal(await instructor(dashboard).inputValue(), greg.instructor);
  await shot("teacher-options");
  await button(dashboard, "Close").click();
  await choose({ instructor: "An Instructor & Co" });
  assert.equal(await twoSum.getAttribute("href"), compareUrl + "+An+Instructor+%26+Co");
  await choose(tuf);
  assert.equal(await twoSum.getAttribute("href"), tufUrl);
  assert.match(await twoSum.getAttribute("aria-description"), /Search YouTube.*take U forward/);
  await choose("all");
  assert.equal(await twoSum.getAttribute("href"), compareUrl);
  assert.equal(await allLink.count(), 0);
  assert.equal(await video("Merge Sorted Lists").getAttribute("href"),
    youtube + "results?search_query=LeetCode+merge+two+sorted+lists+solution");
  await choose("neetcode");
  assert.deepEqual(await plan(), firstPlan);
  assert.deepEqual(await history(), before);
  console.log("Teacher selection, stale editor, aliases, persistence and one-off YouTube search passed");

  const editVideo = async (page) => {
    await button(page, "Set video for Two Sum").click();
    const input = page.getByLabel("YouTube video URL");
    await input.waitFor();
    return input;
  };
  const other = await context.newPage();
  await other.goto(base + "dashboard.html");
  const stale = await editVideo(other);
  await dashboard.bringToFront();
  const field = await editVideo(dashboard);
  await field.fill("https://youtube.com.example.com/watch?v=g_12345-ABC");
  await button(dashboard, "Save video").click();
  await dashboard.getByText(/Use an HTTPS YouTube/).waitFor();
  assert.deepEqual(await plan(), firstPlan);
  await field.fill("https://youtu.be/g_12345-ABC?si=tracking");
  assert.equal(await dashboard.getByText(/Use an HTTPS YouTube/).count(), 0);
  await shot("video-help");
  await button(dashboard, "Save video").click();
  await dashboard.getByText("Video saved").waitFor();
  await stale.fill("https://youtu.be/KLlXCFG5TnA");
  await button(other, "Save video").click();
  await other.getByText(/Video changed/).waitFor();
  await other.close();
  await dashboard.reload();
  const customUrl = youtube + "watch?v=g_12345-ABC";
  assert.equal(await twoSum.getAttribute("href"), customUrl);
  assert.deepEqual(await plan(), { ...firstPlan, videoIds: { "two-sum": "g_12345-ABC" } });
  await dashboard.locator(".row").filter({ hasText: "Two Sum" }).getByText("Record review").click();
  assert.equal(await dashboard.locator(".assessment .video-help").getAttribute("href"), customUrl);
  await button(dashboard, "Close").click();
  await choose(greg);
  assert.equal(await twoSum.getAttribute("href"), customUrl);
  await choose(tuf);
  assert.equal(await twoSum.getAttribute("href"), customUrl);
  await choose("all");
  assert.equal(await twoSum.getAttribute("href"), compareUrl);
  assert.equal(await twoRow.getByRole("link", { name: "Saved video" }).getAttribute("href"), customUrl);
  await choose("neetcode");
  assert.equal(await twoSum.getAttribute("href"), customUrl);
  assert.equal(await (await editVideo(dashboard)).inputValue(), customUrl);
  await button(dashboard, "Use default").click();
  await dashboard.getByText("Default video option restored").waitFor();
  assert.equal(await twoSum.getAttribute("href"), twoSumVideo);
  assert.deepEqual(await plan(), firstPlan);
  assert.deepEqual(await history(), before);
  assert.deepEqual(videoRequests, [search, gregUrl, compareUrl]);
  console.log("Video fallback, validation, local override, stale edit and reset passed");

  const second = await context.newPage();
  await second.goto(base + "dashboard.html");
  await button(second, "Review order").click();
  await dashboard.bringToFront();
  await button(dashboard, "Review order").click();
  const cards = dashboard.locator(".slide");
  await cards.filter({ hasText: "Two Sum" }).dragTo(cards.first());
  assert.equal(await cards.first().locator("strong").innerText(), "Two Sum");
  await button(dashboard, "Save this order").click();
  await dashboard.getByText("Review order saved").waitFor();
  const ordered = [
    "two-sum",
    "neetcode:merge-sorted-lists",
    "three-sum",
    "zigzag",
  ];
  assert.deepEqual((await plan()).order[day], ordered);
  await button(second, "Save this order").click();
  await second.getByText(/order changed/).waitFor();
  await button(second, "Close").click();
  await options(second);
  await options();
  await dashboard.getByLabel("Automatically open").selectOption("daily");
  await dashboard.getByLabel("Local time").fill("09:15");
  await dashboard.getByLabel("Up to this many").fill("3");
  await button(dashboard, "Save daily settings").click();
  await dashboard.getByText("Daily review settings saved").waitFor();
  await button(second, "Save daily settings").click();
  await second.getByText(/Daily settings changed/).waitFor();
  await second.close();
  await dashboard.reload();
  await dashboard.locator(".row").first().waitFor();
  assert.equal(
    (
      await dashboard.locator(".row").first().locator(".title-link").innerText()
    ).trim(),
    "Two Sum",
  );
  assert.deepEqual((await plan()).daily, {
    time: "09:15",
    count: 3,
    weekdays: false,
  });
  const getAlarm = () =>
    dashboard.evaluate((name) => chrome.alarms.get(name), alarm);
  const wakeup = new Date((await until(getAlarm)).scheduledTime);
  assert.equal(wakeup.getHours(), 9);
  assert.equal(wakeup.getMinutes(), 15);
  const fire = (delay = 0) =>
    sw.evaluate(
      ({ name, delay }) => globalThis.fireReview(name, "09:15", delay),
      { name: alarm, delay },
    );
  await fire(15 * 60000);
  await wait(200);
  assert.equal((await plan()).session, undefined);
  assert.equal(context.pages().length, 1);
  const firstTab = context.waitForEvent("page");
  await fire();
  const task = await firstTab;
  await task.waitForURL(lc + "two-sum/");
  await fire();
  await wait(250);
  assert.equal(context.pages().length, 2);
  assert.deepEqual((await plan()).session, {
    day,
    slugs: ordered.slice(0, 3),
    index: 0,
  });
  assert.deepEqual(await history(), before);
  assert.deepEqual((await plan()).unrated, initial);
  console.log(
    "Drag order, stale dashboards, scheduled local time, count, due-only and one tab passed",
  );

  const pinned = async () => {
    await task.bringToFront();
    await sw.evaluate(() => chrome.action.openPopup());
    return popup();
  };
  const step = async (evaluate, label) => {
    assert.equal(
      await evaluate(
        'document.querySelector(".sequence button")?.textContent.trim()',
      ),
      label,
    );
    await evaluate('document.querySelector(".sequence button").click()');
  };
  const startingPlan = await plan();
  await choose(greg);
  let evaluate = await pinned();
  assert.equal(await evaluate('document.querySelector(".assessment .video-alternate")?.href'), compareUrl);
  const inProgress = await plan();
  assert.deepEqual(inProgress, { ...startingPlan, videoChoice: greg });
  const watchTab = context.waitForEvent("page");
  await evaluate('setTimeout(() => document.querySelector(".assessment .video-help").click(), 25); true');
  const watch = await watchTab;
  await watch.waitForURL(gregUrl);
  assert.equal(context.pages().length, 3);
  assert.equal(task.url(), lc + "two-sum/");
  assert.deepEqual(videoRequests, [search, gregUrl, compareUrl, gregUrl]);
  assert.deepEqual(await plan(), inProgress);
  assert.deepEqual(await history(), before);
  await watch.close();
  await closed();
  await choose("neetcode");
  assert.deepEqual(await plan(), startingPlan);
  console.log("Toolbar instructor video opened one tab without changing the problem, session or reviews");
  evaluate = await pinned();
  assert.equal(
    await evaluate(
      'document.querySelector(".assessment .topic-hint").textContent',
    ),
    "Arrays & Hashing",
  );
  assert.equal(
    await evaluate(
      'document.querySelector(".assessment .level-hint").textContent',
    ),
    "Easy",
  );
  await evaluate('document.querySelector("[value=EASY]").click()');
  await evaluate('document.querySelector("[value=INDEPENDENT]").click()');
  await step(evaluate, "Skip");
  await task.waitForURL(nc + "merge-sorted-lists");
  await closed();
  assert.equal(context.pages().length, 2);
  assert.deepEqual(await history(), before);
  assert.deepEqual((await plan()).unrated, initial);

  evaluate = await pinned();
  assert.equal(
    await evaluate('document.querySelector(".assessment .video-help")?.href'),
    youtube + "watch?v=XIdigk956u0",
  );
  assert.equal(
    await evaluate(
      'document.querySelector(".assessment .topic-hint").textContent',
    ),
    "Linked List",
  );
  assert.equal(
    await evaluate('document.querySelectorAll("input:checked").length'),
    0,
  );
  await evaluate('document.querySelector("[value=OKAY]").click()');
  await evaluate('document.querySelector("[value=SMALL_HINT]").click()');
  await evaluate('document.querySelector("button[type=submit]").click()');
  await until(() =>
    evaluate('document.querySelector("#status").textContent.includes("Saved")'),
  );
  const after = await history();
  assert.equal(after[1].length, 2);
  assert.deepEqual(
    after[0].find((i) => i.slug === "two-sum"),
    before[0][0],
  );
  assert.equal(after[0].find((i) => i.slug === ordered[1]).intervalDays, 7);
  assert.equal((await plan()).unrated.length, 3);
  assert.equal(task.url(), nc + "merge-sorted-lists");
  assert.equal(
    await evaluate(
      'document.querySelector(".sequence button").textContent.trim()',
    ),
    "Next",
  );
  await dismiss(evaluate);
  await task.close();
  await dashboard.bringToFront();
  const resume = dashboard.getByRole("link", {
    name: /Resume daily review 3 of 3/,
  });
  assert.equal(await resume.getAttribute("href"), lc + "three-sum/");
  const reopened = context.waitForEvent("page");
  await resume.click();
  await (await reopened).waitForURL(lc + "three-sum/");
  await sw.evaluate(() => chrome.action.openPopup());
  evaluate = await popup();
  await step(evaluate, "Skip");
  await until(() =>
    evaluate(
      'document.querySelector("#status").textContent.includes("End of today")',
    ),
  );
  await dismiss(evaluate);
  await dashboard.bringToFront();
  await dashboard.locator(".resume").waitFor({ state: "hidden" });
  assert.deepEqual(await history(), after);
  assert.equal((await plan()).session.index, 3);
  await options();
  await dashboard.getByLabel("Automatically open").selectOption("off");
  await button(dashboard, "Save daily settings").click();
  await dashboard.getByText("Automatic opening is off").waitFor();
  await until(async () => !(await getAlarm()));
  assert.equal((await plan()).session, undefined);
  assert.deepEqual(await history(), after);
  console.log(
    "Skip with unsaved ratings, same-tab advance, first real assessment, resume, cap and Off passed",
  );
  assert.equal(await sw.evaluate(() => globalThis.nativeCalls), 0);
  assert.deepEqual(errors, []);
} finally {
  await context?.close();
  await rm(dir, { recursive: true, force: true });
}
