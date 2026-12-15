# Revisit

A personal spaced-review queue for LeetCode. Each recorded attempt supplies new evidence about how independently you can solve that problem.

## Install in Chrome

1. Use the built `dist/` folder or extract the local ZIP into a permanent folder. The folder you select must contain `manifest.json`.
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select that folder.
3. Pin **Revisit** from the Extensions menu. After solving or practicing a problem, click the pin, choose both ratings and **Save assessment**. Wait for the save confirmation before closing the popup.
4. Select **Dashboard** for your review queue. On other sites the popup shows due problems and a manual **Add problem** action.

To update, rebuild in the same location and click **Reload** on the extensions page. Export a backup before moving the folder, changing profiles or removing the extension. Changing the unpacked path can change the extension ID and its storage.

## Daily use

- Click a problem title to open it on LeetCode. Record the result through the pin or **Record review**. You can enter a difficult attempt even if you needed the solution.
- **Add problem** accepts HTTPS links under `leetcode.com/problems/<slug>/` or the www equivalent. Different problem subpages share one slug. You can correct the suggested title in the optional details.
- Your own difficulty and assistance determine scheduling. Official LeetCode difficulty and primary pattern are optional problem metadata. A short note belongs to the current attempt. History shows these details. The queue hides patterns and notes so you can try to recognize the technique yourself.
- **Due today** includes overdue problems, oldest first. **Not today** moves a due problem to tomorrow on the local calendar. It writes only the current due date. It creates no observation and leaves the interval, last assessment and streak intact. History retains the date originally scheduled.
- **Upcoming** sorts by due date. **Recent** shows each problem once, ordered by its latest observation. **All** sorts titles alphabetically. The history icon opens every attempt, latest first.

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

The only manifest permission is [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab). On invocation, the popup checks the active tab URL and uses a matching problem title when available. It keeps the problem identity, not the full browsing URL. No page scripts, submission detection, private APIs, background worker, account, sync, telemetry or remote assets. Opening a problem link makes a normal browser visit to LeetCode.

IndexedDB is local to this extension and browser profile. Device or profile loss, storage eviction and uninstall can lose your library. **Dashboard → Backup → Export JSON** downloads all problems, schedules and observations, including notes, as unencrypted text. Keep this file private. To move computers, export on the source and restore on the destination.

**Restore from a JSON backup** validates the version, records, references, sequence and v1 scheduling results. Check the counts and choose **Replace library** to overwrite the entire current library. There is no merge or undo. Export your current library first. Restore rechecks the preview against the current problems and replaces both stores in one transaction. Errors roll back the transaction.

## Development

Use Node 22.23.2 in this directory. The dependency lockfile and scripts are standalone.

```sh
npm ci
npm run build
npx playwright install chromium
npm run check
```

`npm run check` runs TypeScript, ESLint, Vitest and a production-build Chromium smoke test. `npm run smoke` uses a disposable profile with the bundled Chromium, exercises the toolbar action against an offline LeetCode URL fixture, advances the calendar, tests export/restore and reopens the profile. No personal Chrome data or LeetCode account is involved.

- `src/domain` contains scheduling, calendar arithmetic, schemas and queue ordering. Changes to the algorithm require versioning so previous schedules remain interpretable.
- `src/integration` handles the browser tab and URL normalization. `src/ui` shares one assessment form across both surfaces.
- `src/storage` appends a unique observation and updates its problem in the same transaction. The last observation ID guards competing saves. A new attempt uses a fresh ID. UTC timestamps preserve instants and local date strings preserve study days.
- `public/THIRD-PARTY.txt` contains notices for the bundled dependencies and font.
