# Handoff

**Active:** none
**Last updated:** 2026-12-25 21:07 EST by Codex

## Local source

- Commit `83549a9` renames Search by instructor to Preferred instructor. Greg Hogg or @GregHogg opens his Two Sum video directly on LeetCode and the NeetCode equivalent. Other unindexed pairs keep the instructor search. Personal overrides, All videos and All YouTube results still work. See [video help](README.md#video-help).
- [Future plans](docs/FUTURE_PLANS.md) includes configurable random practice with topic pools, difficulty percentages and shortages, plus creator-maintained collections. Both are proposals.
- No change to permissions, storage, scheduling or sync. Installed build unchanged.

## Verified

- Node 22.23.2 in a disposable copy. The full check passed typecheck, lint, 83 TypeScript tests, 16 Python tests, build, offline Chromium and mock sync. The dashboard and popup each opened Greg’s exact watch URL in a single new tab. YouTube navigation was intercepted. The published title and channel were checked separately.
- Installed build at 519ce90 still uses Search by instructor. Previously verified NeetCode playback and Greg Hogg search for Two Sum in Chrome H, then restored NeetCode. The manifest still says 1.1.0 and the release archive is unchanged.

## Next step

When assigned, start the first manual pass using [Claude’s video curation brief and log](docs/VIDEO_CURATION.md). No channel pass has started. Before a separately approved install, back up both libraries and use the [video checklist](REVIEW_CHANGES.md) to verify direct playback.

## Boundaries

Build and test in a disposable copy because `dist/` is live. Keep review data private and sync disconnected. Export both libraries before an authorized update. Do not publish or reload without approval.
