export const promptSites = {
  LeetCode: "https://leetcode.com",
  NeetCode: "https://neetcode.io",
} as const;
export type PromptSite = keyof typeof promptSites;
export const promptNames = Object.keys(promptSites) as PromptSite[];
const scriptId = (site: PromptSite) => "review-prompt-" + site.toLowerCase();
const access = (site: PromptSite) => ({ origins: [promptSites[site] + "/*"] });

// The persisted dynamic registration is the opt-in. A host grant alone (e.g.
// for sync) never enables a prompt.
export async function promptEnabled(site: PromptSite) {
  const scripts = await chrome.scripting.getRegisteredContentScripts({ ids: [scriptId(site)] });
  return scripts.length > 0 && await chrome.permissions.contains(access(site));
}

export async function injectPrompt(site: PromptSite, tabId: number) {
  if (!(await promptEnabled(site))) return;
  await chrome.scripting.executeScript({
    target: { tabId }, files: ["review-submit.js"],
  }).catch(() => {}); // The tab may have navigated.
}

export async function disablePrompt(site: PromptSite) {
  const ids = [scriptId(site)];
  if ((await chrome.scripting.getRegisteredContentScripts({ ids })).length)
    await chrome.scripting.unregisterContentScripts({ ids });
  for (const tab of await chrome.tabs.query({ url: promptSites[site] + "/*" })) {
    if (tab.id !== undefined)
      void chrome.tabs.sendMessage(tab.id, { type: "stop-review-prompt" }).catch(() => {});
  }
}

export async function setPrompt(site: PromptSite, enabled: boolean) {
  if (!enabled) {
    await disablePrompt(site);
    // A native integration may share this grant. Never disconnect it.
    if (!(await chrome.permissions.contains({ permissions: ["nativeMessaging"] })))
      await chrome.permissions.remove(access(site));
    return;
  }
  if (!(await chrome.permissions.request(access(site))))
    throw new Error("Site access declined. Use the toolbar to rate manually.");
  const matches = [promptSites[site] + "/problems/*"];
  if (!(await promptEnabled(site))) {
    await chrome.scripting.registerContentScripts([{
      id: scriptId(site), matches, js: ["review-submit.js"],
      runAt: "document_idle", persistAcrossSessions: true,
    }]);
  }
  for (const tab of await chrome.tabs.query({ url: matches })) {
    if (tab.id !== undefined) await injectPrompt(site, tab.id);
  }
}
