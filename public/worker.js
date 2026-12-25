import { readSubmission } from "./reader.js";

const sites = ["leetcode", "neetcode"];
const origins = {
  leetcode: "https://leetcode.com",
  neetcode: "https://neetcode.io",
};
const host = "org.revisit.sync";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const inUse = new Set();
const work = new Map();
let draining = false;
function call(port, request) {
  return new Promise((resolve, reject) => {
    function cleanup() {
      port.onMessage.removeListener(receive);
      port.onDisconnect.removeListener(lost);
    }
    function receive(data) {
      cleanup();
      if (!data.ok) reject(new Error(data.error || "The Git helper stopped."));
      else resolve(data);
    }
    function lost() {
      const detail = chrome.runtime.lastError?.message;
      cleanup();
      reject(
        new Error(detail || "Git helper unavailable. Check its installation."),
      );
    }
    port.onMessage.addListener(receive);
    port.onDisconnect.addListener(lost);
    try {
      port.postMessage(request);
    } catch (e) {
      cleanup();
      reject(e);
    }
  });
}

// A scan owns one inactive tab. Hand it back immediately if the user selects it.
chrome.tabs.onActivated.addListener(({ tabId }) => inUse.delete(tabId));
chrome.tabs.onRemoved.addListener((id) => inUse.delete(id));

const local = chrome.storage.local;
const config = async (site) => (await local.get(site))[site];
const grant = (site) => ({
  permissions: ["nativeMessaging"],
  origins: [origins[site] + "/*"],
});
async function badge() {
  const states = Object.values(await local.get(sites.map((s) => s + "Status")));
  const failed = states.some((s) => s.error);
  await chrome.action.setBadgeBackgroundColor({
    color: failed ? "#ad4229" : "#1c5544",
  });
  await chrome.action.setBadgeText({
    text: failed ? "!" : states.some((s) => s.busy) ? "…" : "",
  });
}
async function status(site, data) {
  await local.set({ [site + "Status"]: data });
  await badge();
}

async function collect(site, account, since, guard, plan) {
  const home =
    origins[site] +
    (site === "leetcode" ? "/u/" + account + "/" : "/user/" + account);
  const rows = [];
  let current = home;
  const { id } = await chrome.tabs.create({ url: home, active: false });
  inUse.add(id);
  async function own() {
    await guard();
    const tab = await chrome.tabs.get(id);
    if (
      !inUse.has(id) ||
      tab.active ||
      (tab.pendingUrl && tab.pendingUrl !== current)
    ) {
      inUse.delete(id);
      throw new Error("Scan tab changed. Try again.");
    }
    return tab;
  }
  async function get(url, action, args = {}) {
    if (url !== current) {
      const tab = await own();
      if (tab.url !== current || tab.pendingUrl)
        throw new Error("Scan tab changed. Try again.");
      await chrome.tabs.update(id, { url });
      current = url;
    }
    for (let i = 0; i < 100; i++) {
      const tab = await own();
      if (tab.status === "complete" && tab.url === url && !tab.pendingUrl) {
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: id },
          func: readSubmission,
          args: [{ action, url, account, ...args }],
        });
        if (result?.error) throw new Error(result.error);
        if (result && !result.pending) {
          await own();
          return result.data;
        }
      }
      await pause(250);
    }
    throw new Error("Sign in to the paired account and retry.");
  }
  try {
    if (site === "leetcode") {
      let offset = 0;
      const seen = new Set();
      for (;;) {
        const page = await get(home, "lc", { offset });
        if (seen.has(page.first))
          throw new Error("Repeated LeetCode page. Retry later.");
        seen.add(page.first);
        rows.push(...page.rows.filter((r) => r.epoch >= since));
        if (!page.hasNext || page.last < since) break;
        offset += page.size;
        await pause(6200);
      }
    } else {
      const from = new Date(since * 1000).toISOString().slice(0, 10);
      const days = [];
      for (
        let year = new Date().getUTCFullYear();
        year >= Math.max(2019, Number(from.slice(0, 4)));
        year--
      ) {
        const activity = await get(home, "year", { year });
        if (activity === null) break;
        days.push(...activity.filter((d) => d.date >= from));
      }
      for (const d of days) {
        const list = await get(origins[site] + "/activity/" + d.date, "day", d);
        rows.push(...list.filter((r) => r.epoch >= since));
      }
    }
    rows.sort(
      (a, b) =>
        a.epoch - b.epoch ||
        Number(a.id ?? a.key.split(":")[1]) -
          Number(b.id ?? b.key.split(":")[1]),
    );
    await guard();
    const indexes = await plan(
      rows.map((row) => {
        const item = { ...row };
        delete item.code;
        return item;
      }),
    );
    const codes = [];
    for (const i of indexes) {
      const row = rows[i];
      if (site === "neetcode") {
        if (
          !/^https:\/\/neetcode\.io\/problems\/[a-z0-9-]+\/history\?submissionIndex=\d+$/.test(
            row.url,
          )
        )
          throw new Error("Invalid NeetCode link.");
        codes.push(await get(row.url, "code"));
      } else codes.push(row.code);
    }
    return codes;
  } finally {
    if (inUse.has(id)) {
      try {
        const tab = await chrome.tabs.get(id);
        if (!tab.active && tab.url === current && !tab.pendingUrl)
          await chrome.tabs.remove(id);
      } catch {
        /* Already closed. */
      }
      inUse.delete(id);
    }
  }
}

async function syncSite(site, settings, full, previous) {
  const { identity, repeat, days, revision } = settings;
  const guard = async () => {
    if (
      (await config(site))?.revision !== revision ||
      !(await chrome.permissions.contains(grant(site)))
    )
      throw new Error("Sync settings changed. Please retry.");
  };
  await guard();
  const port = chrome.runtime.connectNative(host);
  try {
    const info = await call(port, {
      action: "scan",
      site,
      identity,
      policy: { repeat, days },
    });
    if ((info.visibility ?? "private") !== (identity.visibility ?? "private"))
      throw new Error("Destination visibility changed. Reconnect this site.");
    const start = Math.floor(Date.now() / 1000);
    const since = full
      ? 0
      : previous
        ? Math.max(0, previous - 172800)
        : info.since || start - 172800;
    const codes = await collect(
      site,
      identity.account,
      since,
      guard,
      async (rows) => (await call(port, { action: "plan", rows })).indexes,
    );
    const encoder = new TextEncoder();
    for (let offset = 0; offset < codes.length;) {
      const batch = codes.slice(offset, offset + 100);
      while (
        batch.length > 1 &&
        encoder.encode(JSON.stringify(batch)).length > 14000000
      )
        batch.pop();
      await guard();
      await call(port, { action: "batch", codes: batch });
      offset += batch.length;
    }
    await guard();
    const result = await call(port, { action: "publish" });
    return {
      checked: start,
      added: result.added,
      total: result.total,
      skipped: result.skipped,
    };
  } finally {
    port.disconnect();
  }
}

async function processJobs() {
  if (draining) return;
  draining = true;
  try {
    while (work.size) {
      const [site, mode] = work.entries().next().value;
      work.delete(site);
      const settings = await config(site);
      if (!settings || (mode === "auto" && !settings.auto)) continue;
      const prior = (await local.get(site + "Status"))[site + "Status"] || {};
      await status(site, { checked: prior.checked, busy: true });
      let result;
      try {
        result = await syncSite(
          site,
          settings,
          mode === "history",
          prior.checked,
        );
      } catch (error) {
        result = {
          checked: prior.checked,
          error: String(error.message).slice(0, 180),
        };
      }
      if ((await config(site))?.revision === settings.revision)
        await status(site, result);
    }
  } finally {
    draining = false;
  }
}
function schedule(site, mode = "auto") {
  if (work.get(site) !== "history" && (!work.has(site) || mode !== "auto"))
    work.set(site, mode);
  void processJobs();
}

// A problem can open via history.pushState without loading a new document.
// Registered scripts cover normal page loads. Handle already-open tabs too.
async function watchTab(site, tabId) {
  if (inUse.has(tabId) || !(await config(site))?.auto) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["watch.js"],
    });
  } catch {
    /* Tab navigated or access was revoked. */
  }
}
chrome.tabs.onUpdated.addListener((id, change) => {
  if (!change.url) return;
  const site = sites.find((s) =>
    change.url.startsWith(origins[s] + "/problems/"),
  );
  if (site) void watchTab(site, id);
});

async function observe(site, enabled) {
  const id = "revisit-" + site;
  const scripts = await chrome.scripting.getRegisteredContentScripts({
    ids: [id],
  });
  if (enabled && !scripts.length) {
    await chrome.scripting.registerContentScripts([
      {
        id,
        matches: [origins[site] + "/problems/*"],
        js: ["watch.js"],
        runAt: "document_idle",
      },
    ]);
  }
  if (!enabled) {
    if (scripts.length)
      await chrome.scripting.unregisterContentScripts({ ids: [id] });
    for (const tab of await chrome.tabs.query({ url: origins[site] + "/*" })) {
      chrome.tabs.sendMessage(tab.id, { type: "stop", site }).catch(() => {});
    }
    await chrome.alarms.clear("followup-" + site);
    await chrome.alarms.clear("catchup-" + site);
  } else if (!(await chrome.alarms.get("catchup-" + site))) {
    await chrome.alarms.create("catchup-" + site, { periodInMinutes: 720 });
  }
}
async function disconnect(site) {
  work.delete(site);
  await local.remove([site, site + "Status"]);
  await badge();
  await observe(site, false);
  await chrome.permissions.remove({ origins: grant(site).origins });
  if (!Object.keys(await local.get(sites)).length)
    await chrome.permissions.remove({ permissions: ["nativeMessaging"] });
}
async function control({
  type,
  site,
  repeat,
  days,
  auto,
  visibility = "private",
  publicApproved,
}) {
  const existing = await config(site);
  if (type === "off") return disconnect(site);
  if (!(await chrome.permissions.contains(grant(site))))
    throw new Error("Allow this site and the local helper to connect.");
  if (type === "pair" && !existing) {
    if (
      !["private", "public"].includes(visibility) ||
      (visibility === "public" && publicApproved !== true)
    )
      throw new Error("Confirm public sharing before connecting.");
    try {
      const port = chrome.runtime.connectNative(host);
      try {
        const {
          account,
          repo,
          timezone,
          visibility: verified,
        } = await call(port, {
          action: "info",
          site,
        });
        if (!/^[A-Za-z0-9_-]{1,80}$/.test(account) || !repo)
          throw new Error("Check the local pairing.");
        if (verified !== undefined && !["public", "private"].includes(verified))
          throw new Error("Unsupported repository visibility.");
        if ((verified ?? "private") !== visibility)
          throw new Error(
            verified
              ? `${repo} is ${verified}. You selected ${visibility}. Nothing connected.`
              : "This helper only supports private repositories. Upgrade it for public targets.",
          );
        const identity = { site, account, repo, timezone };
        if (verified) identity.visibility = verified;
        if (await config(site))
          throw new Error("This site is already connected.");
        await local.set({
          [site]: {
            identity,
            auto: false,
            repeat: "interval",
            days: 30,
            revision: crypto.randomUUID(),
          },
        });
      } finally {
        port.disconnect();
      }
    } catch (error) {
      // Never tear down a pairing completed by another dashboard while
      // this request was waiting for repository verification.
      if (!(await config(site))) {
        const prompts = await chrome.scripting.getRegisteredContentScripts({
          ids: ["review-prompt-" + site],
        });
        if (!prompts.length)
          await chrome.permissions.remove({ origins: grant(site).origins });
        if (!Object.keys(await local.get(sites)).length)
          await chrome.permissions.remove({ permissions: ["nativeMessaging"] });
      }
      throw error;
    }
    return;
  }
  if (!existing) throw new Error("Connect this site first.");
  if (type === "save") {
    if (
      !["all", "first", "interval"].includes(repeat) ||
      !Number.isInteger(days) ||
      days < 1 ||
      days > 36500 ||
      typeof auto !== "boolean"
    )
      throw new Error("Choose a repeat interval between 1 and 36,500 days.");
    const next = {
      ...existing,
      auto,
      repeat,
      days,
      revision: crypto.randomUUID(),
    };
    await observe(site, auto);
    await local.set({ [site]: next });
    if (auto) {
      for (const tab of await chrome.tabs.query({
        url: origins[site] + "/problems/*",
      }))
        void watchTab(site, tab.id);
      schedule(site);
    }
  } else if (["now", "history"].includes(type)) schedule(site, type);
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (
    sender.url === chrome.runtime.getURL("dashboard.html") &&
    sites.includes(msg.site)
  ) {
    control(msg).then(
      () => reply({ ok: true }),
      (error) => reply({ error: error.message }),
    );
    return true;
  }
  if (
    !sender.tab ||
    inUse.has(sender.tab.id) ||
    !["watching", "accepted", "submitted"].includes(msg.type)
  )
    return;
  const u = new URL(sender.url);
  const site = sites.find((s) => origins[s] === u.origin);
  if (!site || !u.pathname.startsWith("/problems/")) return;
  config(site).then(async (settings) => {
    if (!settings?.auto) return reply({ active: false });
    if (msg.type !== "watching") {
      await chrome.alarms.create("followup-" + site, {
        when: Date.now() + 60000,
      });
      if (msg.type === "accepted") schedule(site);
    }
    reply({ active: true });
  });
  return true;
});
chrome.alarms.onAlarm.addListener(({ name }) => {
  if (/^(followup|catchup)-(leetcode|neetcode)$/.test(name))
    schedule(name.split("-")[1]);
});
async function restore(startup) {
  for (const site of sites) {
    const settings = await config(site);
    if (!settings) continue;
    if (!(await chrome.permissions.contains(grant(site)))) {
      await disconnect(site);
      continue;
    }
    if (startup) {
      await observe(site, settings.auto);
      if (settings.auto) schedule(site);
      else if ((await local.get(site + "Status"))[site + "Status"]?.busy)
        await status(site, { error: "Scan interrupted. Please retry." });
    }
  }
}
chrome.permissions.onRemoved.addListener(() => void restore(false));
chrome.runtime.onStartup.addListener(() => void restore(true));
chrome.runtime.onInstalled.addListener(() => void restore(true));
void local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
