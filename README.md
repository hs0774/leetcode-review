# Revisit

A personal spaced-review queue for LeetCode, NeetCode or both. Each recorded attempt supplies new evidence about how independently you can solve that problem.

## Features in the source build

Compared with the 1.1.0 release archive, this source adds optional Submit prompts, scheduled reviews, local onboarding, separate Unrated backups, topic filters, review hints, direct video links and per-site GitHub visibility checks. See [the change summary and test plan](REVIEW_CHANGES.md) before building. The standard build writes into `dist/`.

## Install in Chrome

1. Use the built `dist/` folder or extract the release ZIP and select its `dist/` folder. The folder you select must contain `manifest.json`.
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select that folder.
3. Pin **Revisit** from the Extensions menu. After solving or practicing a problem, click the pin, choose both ratings and **Save assessment**. Wait for the save confirmation before closing the popup.
4. Select **Dashboard** for your review queue. On other sites the popup shows due problems and a manual **Add problem** action.

To update, rebuild in the same location and click **Reload** on the extensions page. Export a backup before moving the folder, changing profiles or removing the extension. Changing the unpacked path can change the extension ID and its storage.

## Daily use

- Click a problem title to open it on its original site. Record the result through the pin or **Record review**. You can enter a difficult attempt even if you needed the solution.
- **Add problem** accepts HTTPS links under `leetcode.com/problems/<slug>/` and `neetcode.io/problems/<slug>` or their www equivalents. Subpages share a history within a site. The same problem on both sites gets two separate histories, schedules and source links. When both are present the site filter applies to the queue and due count. You can correct the suggested title in the optional details.
- Your own difficulty and assistance determine scheduling. A short note belongs to the current attempt. History shows your ratings and notes. By default the review queue hides the topic and problem difficulty.
- **Due today** includes overdue problems, oldest first. **Not today** moves a due problem to tomorrow on the local calendar. It writes only the current due date. It creates no observation and leaves the interval, last assessment and streak intact. History retains the date originally scheduled.
- **Upcoming** sorts by due date. **Recent** shows each problem once, ordered by its latest observation. **All** sorts titles alphabetically. The history icon opens every attempt, latest first.

### Topics and review hints

- **Dashboard → Topics** shows due and total counts for the selected site or both sites. Choose a topic to narrow the current dashboard view. Use **All** to see all problems in that topic. Clear the filter with the × beside its name. Reopening the dashboard starts with all topics. The filter leaves daily openings, saved order, dates and intervals alone.
- **Review options → Review display** has two independent switches, **Show topic** and **Show problem difficulty**. Both start off. Changes apply immediately in Revisit, including the assessment popup and review order cards. The switches have no effect on the original problem website. Personal difficulty stays in History and Recent.
- Use the **pencil** beside a problem title to edit its primary pattern and site difficulty without recording a review. This also works on Unrated plans. Saved patterns take priority and custom patterns can form their own groups. Clearing a field falls back to a local suggestion when available. The two sites have separate records.
- The 18 standard topics follow the [NeetCode 150 categories](https://neetcode.io/practice/practice/neetcode150). Suggestions use a bundled list of common URL slugs and may differ from current site labels. Unrecognized links without saved labels show **Unclassified** and **Difficulty unknown**. Revisit does not read your account to fill these in.
- Review and Unrated exports include the labels you saved. Display switches stay local. To bring in old solves, use **Import past solves** with a local list or a Revisit archive README. GitHub sync archives code separately.

### Video help

- In **Dashboard → Review options → Stuck?**, choose **NeetCode videos** (default), **Preferred instructor** or **All YouTube results**, then click **Save video settings**. This preference applies to both sites in this browser profile.
- On a problem page, click the Revisit pin and choose **Stuck?**. In the dashboard, use the same link beside a problem. A play icon opens the matching explanation. An arrow opens a YouTube search. Hover for the destination. Chrome may close the popup and discard unsaved choices. The problem remains open.
- **Preferred instructor** lets you enter a name or handle such as Greg Hogg or take U forward. **Stuck?** opens a direct link for a known problem and instructor pair. For example, Greg Hogg or @GregHogg opens [Greg’s Two Sum explanation](https://www.youtube.com/watch?v=aRE7Nxb3Qfs) on LeetCode Two Sum and its NeetCode equivalent. This is the only bundled Greg Hogg link so far. When no link is known, Revisit searches YouTube using the problem and instructor. Results may include other creators. **NeetCode videos** follows the same rule using the NeetCode index. A video you saved for this problem takes priority in either mode.
- For a shorter explanation, click **All videos** to compare results without changing your preference. To search across teachers every time, choose **All YouTube results**. In that mode, **Stuck?** always opens the general search and **Saved video** opens your personal link if present. YouTube controls ranking, availability and duration filters.
- The [NeetCode index](https://github.com/neetcode-gh/leetcode/blob/main/.problemSiteData.json) supplies 450 direct problem links. Revisit recognizes 52 alternate NeetCode slugs. See [third-party notices](public/THIRD-PARTY.txt).
- Use the dashboard chain icon to save a specific YouTube link per site and problem. **Use default** removes the saved link. Revisit keeps only the video ID and drops tracking parameters, playlists and start times. Video preferences stay out of both backup files and GitHub sync.
- Links open in a new tab only on click. Searches use a public problem slug, its site when known and optionally the teacher. Your edited title, code, notes and ratings stay out of the link. Choosing a teacher or opening help leaves review dates, ratings and sequence position alone.

## Scheduling v1

First intervals in calendar days are as follows.

| Personal difficulty | Independent | Small hint | Significant help | Needed solution |
| ------------------- | ----------: | ---------: | ---------------: | --------------: |
| Easy                |          60 |         14 |                3 |               1 |
| Okay                |          21 |          7 |                2 |               1 |
| Hard                |           7 |          4 |                2 |               1 |
| Brutal              |           3 |          2 |                1 |               1 |

For a review, the growth basis is the smaller of elapsed calendar days and the previous scheduled interval. Reviewing early gives less credit. An overdue date or snooze earns no extra growth.

- **Easy or Okay, independent** multiplies the basis by 2.5 or 2 respectively. Add 0.5 to the multiplier starting with the second consecutive strong independent assessment, counting a strong first solve.
- **Hard, independent** or **Easy or Okay, small hint** multiplies by 1.3, increasing by at least one day up to a 21-day cap.
- **All other outcomes** return to their first-interval cell. Only strong independent results sustain a streak.
- Round up to whole days, capped at 180. Same-day retries are separate observations and can shorten the interval, but cannot grow the interval or streak.

These are transparent starting heuristics. A hard attempt with significant help returns in two days even after months of successful reviews.

## Data, privacy and recovery

The popup uses [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) to recognize the URL and title when invoked. Reviews work without persistent site access. GitHub sync starts off. The extension has local settings, scripting and alarm capabilities. Sync requests site access and native messaging at connection. Each optional Submit prompt requests only its site's access. Daily reviews and importing a local list need no site permission. No telemetry or remote assets.

### Optional GitHub sync

Follow the [helper setup guide](helper/README.md) for Chrome on macOS or Linux. From **Dashboard → GitHub sync**, connect either site or both. Each site uses a separate existing repository. Private is the default. For a public archive, explicitly choose public for that site in both the helper and dashboard and acknowledge who can see the contents. This checks the repository's visibility without changing it. New connections start in Manual mode. Choose every accepted submission, one per problem or a minimum number of calendar days between synced solves (default 30). An acceptance never creates a rating or changes a review date.

The optional worker uses a dedicated tab to verify the paired profile and collect accepted submissions. Automatic checks run on acceptance signals, after submission, on Chrome startup and every 12 hours while Chrome runs. Manual scans can catch up or import full available history. Source code and submission details go to your selected GitHub repositories through the local helper. Public repositories expose the code including comments, links, submission identifiers, times, language, aggregate activity and Git author name and email. Problem statements are not collected. New pairings require authenticated GitHub CLI access to read repository metadata. Never enable two independent publishers for the same site.

### Local backups

LeetCode-only backups retain v1 format. Libraries with NeetCode data export as v2 with site-specific keys. Both are accepted. The original LeetCode database keys stay unchanged. Backups exclude sync settings, account connections and solutions.

IndexedDB is local to this extension and browser profile. Device or profile loss, storage eviction and uninstall can lose your library. **Dashboard → Backup → Export JSON** downloads assessed problems, schedules and observations, including notes, as unencrypted text. Keep this file private. To move computers, export on the source and restore on the destination.

**Restore from a JSON backup** validates the version, records, references, sequence and v1 scheduling results. Check the counts and choose **Replace library** to overwrite the assessed library and its history. Unrated plans are separate. There is no merge or undo. Export your current library first. Restore rechecks the preview against the current problems and replaces both stores in one transaction. Errors roll back the transaction.

**Dashboard → Backup → Export unrated plans** downloads a second unencrypted file for provisional entries, including edited titles, known solve dates and chosen first-review dates. Use both exports for a move. Restore the assessed library first. Select the plans file in the same file picker, check the new and already-listed counts and choose **Add missing plans**. Cancel leaves everything untouched. Restore skips existing site/problem keys, checks again before writing, and never creates assessments. A file containing malformed entries or duplicate keys is rejected as a whole. Neither file carries daily settings, active sequences or custom display order.

## Development

Use Node 22.23.2, Python 3.9+ and Git in this directory. The dependency lockfile and scripts are standalone.

```sh
npm ci
npm run build
npx playwright install chromium
npm run check
```

`npm run check` runs TypeScript, ESLint, Vitest, temporary Git archive tests and production-build Chromium tests. `npm run smoke` uses a disposable profile with the bundled Chromium, exercises the toolbar action against an offline LeetCode URL fixture, advances the calendar, tests export/restore and reopens the profile. A separate review test exercises both sites’ Submit prompts, dismissal, drag ordering, daily alarms, Skip and Resume using offline fixtures, simulated permission responses and a controlled clock. A third test uses a simulated native bridge and offline site pages to test sync. The tests use no personal Chrome data or real GitHub writes.

- `src/domain` contains scheduling, calendar arithmetic, schemas and queue ordering. Changes to the algorithm require versioning so previous schedules remain interpretable.
- `src/integration` handles the browser tab and URL normalization. `src/ui` shares one assessment form across both surfaces.
- `src/storage` appends a unique observation and updates its problem in the same transaction. The last observation ID guards competing saves. A new attempt uses a fresh ID. UTC timestamps preserve instants and local date strings preserve study days.
- `public/THIRD-PARTY.txt` contains notices for the bundled dependencies and font.

---

Revisit is made by [Ordinary Infinity](https://www.ordinaryinfinity.com/).
