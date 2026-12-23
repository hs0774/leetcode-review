(() => {
  // The same isolated world can receive both a normal and a same-tab navigation.
  if (
    !["https://leetcode.com", "https://neetcode.io"].includes(
      location.origin,
    ) ||
    globalThis.revisitWatching ||
    !location.pathname.startsWith("/problems/")
  )
    return;
  globalThis.revisitWatching = true;
  // Unregistering stops future injections. Also stop existing observers on disable.
  const site = location.hostname === "leetcode.com" ? "leetcode" : "neetcode";
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  const text = (node) => (node.innerText || node.textContent || "").trim();
  // Only trigger work. Never source code from the editor or the result notification.
  let lastAccept = 0,
    lastSubmit = 0;
  function trigger(kind) {
    if (!chrome.runtime?.id || !location.pathname.startsWith("/problems/"))
      return;
    const now = Date.now();
    if (kind === "accepted") {
      if (now - lastAccept < 8000 || (!lastSubmit && document.hidden)) return;
      lastAccept = now;
    } else {
      if (now - lastSubmit < 1800 || document.hidden) return;
      lastSubmit = now;
    }
    chrome.runtime
      .sendMessage({ type: kind })
      .then((r) => {
        if (!r?.active) stop();
      })
      .catch(stop);
  }
  document.addEventListener(
    "click",
    (e) => {
      if (!e.isTrusted) return;
      const b = e.target.closest?.(
        'button,[role=button],[data-e2e-locator*="submit"]',
      );
      if (
        b &&
        /submit/i.test(
          [
            text(b),
            b.title,
            b.getAttribute("aria-label"),
            b.getAttribute("data-e2e-locator"),
          ].join(" "),
        )
      )
        trigger("submitted");
    },
    options,
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.isTrusted && e.key === "Enter" && (e.ctrlKey || e.metaKey))
        trigger("submitted");
    },
    options,
  );
  const looksAccepted = (node) => {
    if (node.nodeType === 3) return node.textContent.trim() === "Accepted";
    if (
      node.nodeType !== 1 ||
      node.matches("script,style,pre,code") ||
      node.closest(".monaco-editor,textarea")
    )
      return false;
    const val = node.textContent;
    return (
      val.length < 45000 &&
      /Accepted/.test(val) &&
      (val.trim() === "Accepted" ||
        /(?:^|\n)\s*Accepted\s*(?:\n|$)/.test(node.innerText || ""))
    );
  };
  const observer = new MutationObserver((changes) => {
    if (
      !window.document?.body ||
      !location.pathname.startsWith("/problems/") ||
      Date.now() - lastAccept < 8000
    )
      return;
    if (
      changes.some((c) =>
        c.type === "characterData"
          ? looksAccepted(c.target)
          : [...c.addedNodes].some(looksAccepted),
      )
    )
      trigger("accepted");
  });
  observer.observe(document.body, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  function stop() {
    delete globalThis.revisitWatching;
    controller.abort();
    observer.disconnect();
    chrome.runtime.onMessage.removeListener(onStop);
  }
  function onStop(msg, sender) {
    if (
      sender.id === chrome.runtime.id &&
      msg.type === "stop" &&
      msg.site === site
    )
      stop();
  }
  chrome.runtime.onMessage.addListener(onStop);
  chrome.runtime
    .sendMessage({ type: "watching" })
    .then((r) => {
      if (!r?.active) stop();
    })
    .catch(stop);
})();
