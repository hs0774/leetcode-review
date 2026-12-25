// Only installed on opted-in problem pages. No acceptance or editor inspection.
(() => {
  if (globalThis.revisitSubmitListener || window.top !== window ||
      !["https://leetcode.com", "https://neetcode.io"].includes(location.origin) ||
      !location.pathname.startsWith("/problems/")) return;
  const controller = new AbortController();
  globalThis.revisitSubmitListener = true;
  let timer;
  let lastClick = -Infinity;
  function stop() {
    clearTimeout(timer);
    controller.abort();
    delete globalThis.revisitSubmitListener;
    if (chrome.runtime?.id) chrome.runtime.onMessage.removeListener(onMessage);
  }
  function onMessage(message, sender) {
    if (sender.id === chrome.runtime.id && message?.type === "stop-review-prompt") stop();
  }
  chrome.runtime.onMessage.addListener(onMessage);
  document.addEventListener("click", (event) => {
    if (!event.isTrusted || event.button !== 0 || document.hidden) return;
    const slug = location.pathname.match(/^\/problems\/([a-z0-9-]+)(?:\/|$)/)?.[1];
    const button = event.target.closest?.('button,[role="button"],[data-e2e-locator="console-submit-button"]');
    if (!slug || !button || button.matches(':disabled,[aria-disabled="true"]')) return;
    const submit = button.getAttribute("data-e2e-locator") === "console-submit-button" ||
      [button.getAttribute("aria-label"), button.title, button.textContent].some(
        label => /^submit(?: solution| code)?(?:\s*\(.*\))?$/i.test(label?.trim() || "")
      );
    if (!submit || performance.now() - lastClick < 2000) return;
    lastClick = performance.now();
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!chrome.runtime?.id) return stop();
      if (document.hidden || !document.hasFocus() ||
          location.pathname.split("/")[2] !== slug) return;
      chrome.runtime.sendMessage({type: "review-prompt", slug}).catch(stop);
    }, 600);
  }, {capture: true, signal: controller.signal});
})();
