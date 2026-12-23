// Serialized by chrome.scripting only into a scan's dedicated inactive tab.
export async function readSubmission(msg) {
  if (location.href !== msg.url) return { pending: true };
  const account = msg.account;
  const lc = location.hostname === "leetcode.com";
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const text = (node) => (node.innerText || node.textContent || "").trim();
  const visible = (node) =>
    node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility !== "hidden";
  const elements = (rule) => [...document.querySelectorAll(rule)];
  const requireValue = (ok, reason) => {
    if (!ok) throw new Error(reason);
  };
  async function until(get, reason, timeout = 18000) {
    const deadline = Date.now() + timeout;
    do {
      const value = get();
      if (value) return value;
      await pause(240);
    } while (Date.now() < deadline);
    throw new Error(reason);
  }
  const editProfile = () =>
    elements("a[href]").some(
      (a) => visible(a) && /^edit profile$/i.test(text(a)),
    );

  async function leetPage(offset) {
    requireValue(
      lc &&
        location.pathname === "/u/" + account + "/" &&
        Number.isInteger(offset) &&
        offset >= 0,
      "Incorrect profile page.",
    );
    await until(
      () =>
        editProfile() &&
        elements("a[href]").some((a) =>
          ["/u/" + account, "/u/" + account + "/"].includes(a.pathname),
        ),
      "Sign in to LeetCode with your paired account.",
    );
    const reply = await fetch(
      "/api/submissions/?offset=" + offset + "&limit=20",
      {
        cache: "no-store",
        credentials: "same-origin",
        redirect: "error",
      },
    );
    requireValue(
      reply.ok && reply.headers.get("content-type")?.includes("json"),
      "Open LeetCode and verify your login, then retry.",
    );
    const page = await reply.json();
    const items = page.submissions_dump;
    requireValue(
      Array.isArray(items) &&
        (items.length || !page.has_next) &&
        typeof page.has_next === "boolean",
      "LeetCode history unavailable.",
    );
    requireValue(editProfile(), "Profile changed. Sign in again.");
    const rows = [];
    for (const r of items) {
      requireValue(
        Number.isSafeInteger(+r.timestamp) &&
          +r.timestamp > 0 &&
          r.status_display,
        "LeetCode history format changed.",
      );
      if (r.status_display !== "Accepted") continue;
      requireValue(
        +r.status === 10 &&
          r.url === "/submissions/detail/" + r.id + "/" &&
          r.code,
        "An accepted solution is not available yet.",
      );
      rows.push({
        site: "leetcode",
        account,
        status: r.status_display,
        id: r.id,
        title: r.title,
        slug: r.title_slug,
        lang: r.lang_name || r.lang,
        epoch: +r.timestamp,
        code: r.code,
        url: "https://leetcode.com" + r.url,
      });
    }
    return {
      rows,
      first: items[0]?.id,
      size: items.length,
      hasNext: page.has_next,
      last: Number(items.at(-1)?.timestamp || 0),
    };
  }

  async function neetYear(year) {
    requireValue(
      !lc && location.pathname === "/user/" + account && Number.isInteger(year),
      "Incorrect NeetCode profile page.",
    );
    const isOwner = () =>
      editProfile() &&
      document.body.innerText.split(/\s+/).includes("@" + account);
    await until(isOwner, "Sign in to NeetCode with your paired account.");
    const yearButton = () =>
      elements("button").find((b) =>
        /^Year: \d{4}$/.test(b.getAttribute("aria-label") || ""),
      );
    const heading = () =>
      document.body.innerText.match(/([\d,]+)\s+submissions? in (\d{4})/i);
    const current = await until(
      heading,
      "Check the NeetCode activity calendar.",
    );
    if (+current[2] !== year) {
      const b = await until(yearButton, "NeetCode year picker unavailable.");
      b.click();
      const choices = await until(() => {
        const opts = elements("[role=option]").filter((e) =>
          /^\d{4}$/.test(text(e)),
        );
        return opts.length && opts;
      }, "NeetCode year unavailable.");
      const choice = choices.find((e) => text(e) === String(year));
      if (!choice && choices.every((e) => Number(text(e)) > year)) {
        b.click();
        return null;
      }
      requireValue(choice, "NeetCode calendar year missing.");
      choice.click();
    }
    // Wait for the yearly total and all linked days to agree after loading.
    await pause(750);
    const result = await until(() => {
      const h = heading();
      if (!h || +h[2] !== year || !isOwner()) return false;
      const total = Number(h[1].replaceAll(",", ""));
      const days = elements('a[href*="/activity/"]').map((a) => ({
        date: a.pathname.split("/").at(-1),
        count: parseInt(a.getAttribute("aria-label") || a.title, 10),
      }));
      if (
        days.some(
          (d) =>
            !/^\d{4}-\d\d-\d\d$/.test(d.date) ||
            !d.date.startsWith(year + "-") ||
            !(d.count > 0),
        )
      )
        return false;
      if (days.reduce((s, d) => s + d.count, 0) !== total) return false;
      return days;
    }, "NeetCode calendar is incomplete. Retry shortly.");
    return result;
  }

  async function neetDay(date, count) {
    requireValue(
      !lc &&
        location.pathname === "/activity/" + date &&
        Number.isInteger(count) &&
        count > 0,
      "Invalid activity page.",
    );
    const lines = await until(
      () => {
        const body = elements("table tbody tr");
        if (body.length !== count || !document.body.innerText.includes("UTC"))
          return false;
        return body.map((tr) => [
          tr.querySelector("a")?.href,
          ...[...tr.querySelectorAll("td")].map(text),
        ]);
      },
      "NeetCode activity is incomplete for " + date + ".",
    );
    const attempts = [];
    for (const fields of lines) {
      requireValue(fields.length === 8, "Unexpected NeetCode activity table.");
      const [url, title, , status, lang, , , when] = fields;
      if (status !== "Accepted") continue;
      const m = url?.match(
        /^https:\/\/neetcode\.io\/problems\/([a-z0-9-]+)\/history\?submissionIndex=(\d+)$/,
      );
      const stamp = when.match(/^(\d{1,2}):(\d\d)\s*(AM|PM)$/i);
      requireValue(
        m && stamp && +stamp[1] >= 1 && +stamp[1] <= 12 && +stamp[2] < 60,
        "Submission time or link missing.",
      );
      const hours =
        (Number(stamp[1]) % 12) + (stamp[3].toUpperCase() === "PM" ? 12 : 0);
      const epoch =
        Date.parse(
          date + "T" + String(hours).padStart(2, "0") + ":" + stamp[2] + ":00Z",
        ) / 1000;
      requireValue(Number.isFinite(epoch), "Invalid UTC time.");
      attempts.push({
        site: "neetcode",
        account,
        status,
        title,
        lang,
        slug: m[1],
        key: m[1] + ":" + m[2],
        url,
        epoch,
      });
    }
    return attempts;
  }

  async function neetCode() {
    requireValue(
      !lc && /^\/problems\/[a-z0-9-]+\/history$/.test(location.pathname),
      "Invalid submission page.",
    );
    return until(() => {
      const accepted = elements("h1,h2,h3,[role=heading]").some(
        (el) => visible(el) && text(el) === "Accepted",
      );
      const codes = elements("pre code").filter(visible);
      return accepted && codes.length === 1 && codes[0].textContent.trim()
        ? codes[0].textContent
        : false;
    }, "Could not verify the accepted code panel.");
  }

  const read = {
    lc: () => leetPage(msg.offset),
    year: () => neetYear(msg.year),
    day: () => neetDay(msg.date, msg.count),
    code: neetCode,
  }[msg.action];
  try {
    const data = await read();
    requireValue(location.href === msg.url, "Scan tab changed.");
    return { data };
  } catch (error) {
    return { error: error.message };
  }
}
