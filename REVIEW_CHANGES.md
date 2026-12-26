# Review options and onboarding

These features are available when building from source. Run offline checks in a separate copy with synthetic inputs and disposable Chromium profiles to keep the installed extension unchanged.

## What changes

- **Dashboard → Review options → After Submit**. Each platform has its own switch, off by default. It takes effect immediately on site permission approval. A trusted click on a recognized English Submit button on an opted-in problem page opens the standard toolbar popup after a short delay. Only **Save assessment** records the two ratings. Closing, dismissing or leaving the popup does not log an attempt. Manual rating and pasted URLs still work.
- **Dashboard → Review options → Daily reviews**. Choose Off, Every day or Weekdays, a local time, and a maximum of 1–150 items. Save daily settings. One is the initial count. Only the first problem automatically opens in a new active tab. Select the Revisit pin there. **Skip** advances in the same tab, discarding unsaved answers. After saving, **Next** advances in the same tab. An exhausted list ends the sequence and leaves the last page open. If you close the tab, **Resume daily review** on the dashboard opens the first remaining problem that is still due. It passes over rated, snoozed or missing problems and keeps the original count. Skipped problems stay due for manual review. **Not today** retains its existing meaning of explicitly deferring a tracked problem until tomorrow.
- **Dashboard → Review order**. Choose a day, drag cards or use Earlier and Later, then save before changing days. Preview default order and save to reset. For example, move Merge Sorted Lists ahead of Two Sum for tomorrow. Both problems keep their original due dates. Today includes overdue work. A future date previews its scheduled items. When that day arrives, any additional overdue items are eligible too. Saved priorities come first, followed by earliest due date and title. New ordering does not rewrite an active sequence.
- **Dashboard → Import past solves**. Paste one canonical problem URL per line with an optional ISO calendar date, or select a local text list or a Revisit solution archive README. Preview before adding. Use Select all or Clear selection, adjust provisional group dates, and override individual dates. Edit plan changes the title and first-review date while unrated. The first actual assessment uses the regular initial interval table.

Example input

```text
https://leetcode.com/problems/two-sum/ 2025-10-01
https://neetcode.io/problems/two-sum
```

## Boundaries

The Submit trigger observes the user's action only. It cannot tell whether the submission reached the server, passed or failed. It ignores synthetic clicks, Run, hidden pages, inactive tabs and rapid repeats. Keyboard-only shortcuts, full navigations, alternate domains, localization and changed controls may escape detection. Programmatic popup opening requires [Chrome 127+](https://developer.chrome.com/docs/extensions/reference/api/action#method-openPopup) for ordinary installations. If Chrome declines to open it, use the pin.

The manifest adds no permission. Submit prompts use existing optional access to `https://leetcode.com/*` or `https://neetcode.io/*`, with listeners limited to problem pages. They use isolated registrations separate from sync. Disabling a prompt stops its listener and releases site access unless native messaging is already granted, in which case the grant may be shared. Revoking the site's permission, including by disconnecting sync, disables the corresponding prompt. A grant alone does not opt in. The new code neither connects to the native helper nor reads submission results, editor contents or signed-in history.

An independent [Chrome alarm](https://developer.chrome.com/docs/extensions/reference/api/alarms) targets the next local wall-clock time. Both sites participate regardless of dashboard filters. A normal Chrome window is required. Sleep, restart and time-zone changes can delay or skip an opening. Timers arriving 15 minutes or more late are ignored. There is no backlog of missed openings. A daily list is capped and fixed when opened. Skip uses a slot and leaves the problem due. Later items that have become ineligible are passed over. There is no automatic second tab or automatic navigation on Save.

Planning metadata uses a separate local extension storage key. The planner never writes a scheduled problem or observation. The original v1/v2 assessment export and atomic replacement still cover only assessed problems. **Export unrated plans** creates separate `revisit-unrated` v1 JSON. Restore reviews before plans on a new device. Preview checks both local stores and **Add missing plans** rechecks under the shared planner lock. Conflicts always keep local records. No restore replaces the active session, display order or daily settings. The two files are independent, so avoid editing during a move. A real assessment takes precedence over a pending entry with the same site and slug. Real assessment and pending cleanup use different storage systems. An interrupted cleanup can leave a hidden draft, which could reappear if that tracked record is later absent.

The current GitHub **Scan all history → Import history** can archive older eligible submissions. It cannot populate the review queue. The new importer reads only supplied local text. Archived dates are the latest available in that file, which can omit solves due to archive rules. Missing dates are labeled unknown. Unknown dates and dates at least 30 days old default to today, more recent dates to seven days from today. These are editable planning suggestions. No personal difficulty or help is inferred. Same-site repeats use the newest date, the two sites stay distinct, and existing tracked and pending entries are skipped at preview and checked again at confirmation. The preview accepts up to 1,000 new problems per batch and a 2 MB file.

## Offline coverage

Run `npm run check` in a disposable copy. The review browser test in [checks/reviews.mjs](checks/reviews.mjs) uses local stand-ins for both sites. It checks the real toolbar popup and compares synthetic records before and after dismissal, reordering, Skip and an explicit save. It also verifies a three-problem sequence opens one tab, resumes after closing a saved problem and ends at the chosen cap. A second dashboard checks that stale daily settings and order edits are rejected. If you see that warning, reopen the dialog to review the latest values before saving again.

The test checks the scheduled Chrome alarm time and triggers its handler with a controlled clock. Permission responses are simulated and the test extension has pre-granted site access. Real site controls, Chrome permission dialogs and sleep or wake behavior still need manual verification. Repository checks use mock targets. The checklist below includes manual cases beyond the automated suite.

## Video checks

Check **Review options → Stuck?** with a LeetCode problem, its NeetCode alias and an unknown slug. Try NeetCode, a custom instructor, **All videos**, and **All YouTube results** with and without a saved link. Check blank and special-character names, closing without saving, persistence after saving, and stale edits in a second window. Verify the instructor search includes the chosen name and the general search omits it. Confirm only a click opens a tab and that preferences and navigation leave assessments, dates and sequences unchanged.

Try an invalid host, a valid share link, a conflicting edit, a reload and **Use default**. Offline tests intercept YouTube and verify the destinations. Actual playback, availability and search ranking need a live browser check.

## Topic and difficulty checks

Use a disposable profile with two sites, a mix of assessed and Unrated problems, and a problem outside the local catalog. Check all four combinations in Review display, including the toolbar popup and a second dashboard with an unfinished assessment. Check the Topics dialog at a narrow width, site and topic filters together, and clearing the filter. Confirm a topic filter leaves the automatic sequence alone. Use the pencil to change labels on both kinds of records. Export each library and verify label changes leave observations, dates and schedules untouched. Verify stale edits are rejected.

## Offline regression checklist

1. Use a separate source copy and disposable Chrome profile. Keep the installed `dist/`, personal profiles, review backups, site accounts, native host and Git remotes out of the run. No real submissions or network requests. The normal build and smoke scripts overwrite their own `dist/`, so run them only inside the disposable copy.
2. Run type checking, lint, Vitest including `checks/planning.check.ts` and a clean production build. Verify the manifest entry, both module imports, worker startup and the default absence of review alarms, site grants and registered scripts. Exercise existing toolbar capture, manual review, same-day warnings, history, snooze, restart and synthetic backup round-trip.
3. Use offline LeetCode and NeetCode fixtures with fresh per-site permission grants. Check permission denial, trusted Submit clicks, Run, synthetic clicks, rapid repeats, background tabs, same-tab navigation, route changes and disabling on open tabs. Compare fixture data before and after dismissal, partial ratings and a single explicit Save. Confirm no native requests. Check the fallback if popup opening fails.
4. Use a controlled clock and fake tabs. Cover zero due, one due, overdue plus future problems, mixed sites, duplicate alarms, stale alarms, weekday boundaries, DST, sleep, an absent window and restart. With a count of three, expect exactly one new tab. Exercise Skip, Next after Save, a later snoozed problem, tab changes and last-item completion. Verify only a real Save or explicit snooze changes a tracked record.
5. Reorder tomorrow's cards by drag and keyboard buttons, save and reopen. Compare the scheduled dates and history before and after. Check resuming, turning off, restoring the default order and stale actions from a second window.
6. Preview a synthetic 150-row archive and raw URLs. Try malformed links, future dates, repeated slugs, unknown dates and existing tracked records. Check cancellation, selecting a subset, bulk defaults, per-row edits, concurrent imports and reimport. Confirm zero new observations until a first real rating and exactly one afterward. Verify saved records and existing review backup schemas are unchanged.
7. Export and preview synthetic Unrated plans. Cancel, retry, swap files during preview, and check invalid or duplicate entries, a site-specific slug collision, a competing edit and failed storage. Verify assessed history and provisional dates after reload.
8. Use a mock helper and mock repository metadata only. Check independent visibility choices, private defaults, public consent, legacy identity handling, mismatches on connection and before publication, and unchanged settings for the other site. See [the pairing guide](helper/README.md).
