import { localDay } from "./domain/dates";
import { canOpen, nextRun, selectDaily, type Plan } from "./domain/planning";
import { identify, problemUrl } from "./integration/platforms";
import {
  disablePrompt, injectPrompt, promptEnabled, promptNames, promptSites,
} from "./integration/prompts";
import { openLibrary } from "./storage/database";
import { changePlan, loadPlan, planItems, planKey } from "./storage/plan";

function problemSite(url?: string) {
  return promptNames.find(site => url?.startsWith(promptSites[site] + "/problems/"));
}

// Registered scripts handle document loads. Inject once on same-document routing.
chrome.tabs.onUpdated.addListener((id, change) => {
  const site = problemSite(change.url);
  if (site) void injectPrompt(site, id);
});
chrome.permissions.onRemoved.addListener(({ origins }) => {
  for (const site of promptNames) {
    if (origins?.includes(promptSites[site] + "/*")) void disablePrompt(site);
  }
});

async function prompt(sender: chrome.runtime.MessageSender, slug: string) {
  const site = problemSite(sender.url);
  const tabId = sender.tab?.id;
  if (!site || sender.frameId !== 0 || tabId === undefined ||
      !sender.tab?.active || sender.tab.incognito || !(await promptEnabled(site))) return;
  const window = await chrome.windows.getLastFocused();
  if (!window.focused || window.id !== sender.tab.windowId) return;
  const tab = await chrome.tabs.get(tabId);
  const expected = identify(promptSites[site] + "/problems/" + slug);
  if (!expected || !tab.active || tab.pendingUrl || tab.windowId !== window.id ||
      !tab.url || identify(tab.url)?.slug !== expected.slug) return;
  // Reuse the normal popup and its active-tab lookup. No assessment is submitted.
  await chrome.action.openPopup({ windowId: window.id });
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || msg?.type !== "review-prompt" ||
      typeof msg.slug !== "string" || !/^[a-z0-9-]+$/.test(msg.slug)) return;
  prompt(sender, msg.slug).then(() => reply(true), () => reply(false));
  return true;
});

const alarmName = "revisit-daily-review";
async function arm() {
  const { daily } = await loadPlan();
  if (daily) await chrome.alarms.create(alarmName, { when: nextRun(daily, new Date()) });
  else await chrome.alarms.clear(alarmName);
}

async function openDue(scheduled: number) {
  await arm();
  if (!canOpen(await loadPlan(), scheduled, new Date())) return;
  const window = await chrome.windows.getLastFocused({ windowTypes: ["normal"] })
    .catch(() => undefined);
  if (!window || window.incognito || window.id === undefined) return;

  // Claim the day before creating a tab so duplicate alarm delivery cannot
  // open a second batch. A late wake never replays yesterday's problems.
  const first = await changePlan(async plan => {
    const now = new Date();
    if (!plan.daily || !canOpen(plan, scheduled, now)) return;
    const day = localDay(now);
    const db = await openLibrary();
    try {
      const items = await planItems(db, plan);
      const slugs = selectDaily(items, plan, day);
      if (!slugs.length) return;
      plan.session = { day, slugs, index: 0 };
      plan.lastOpened = day;
      return slugs[0];
    } finally {
      db.close();
    }
  });
  if (first && (await loadPlan()).daily) {
    // If the window closed, the dashboard can still resume today's sequence.
    await chrome.tabs.create({ url: problemUrl(first), windowId: window.id, active: true })
      .catch(() => {});
  }
}

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === alarmName) void openDue(alarm.scheduledTime);
});
chrome.storage.onChanged.addListener((changes, area) => {
  const change = changes[planKey];
  if (area !== "local" || !change) return;
  const before = (change.oldValue as Plan | undefined)?.daily;
  const after = (change.newValue as Plan | undefined)?.daily;
  if (JSON.stringify(before) !== JSON.stringify(after)) void arm();
});
chrome.runtime.onInstalled.addListener(() => void arm());
chrome.runtime.onStartup.addListener(() => void arm());
