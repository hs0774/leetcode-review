# Handoff

**Active:** none
**Last updated:** 2026-12-25 20:47 EST by Codex

## State

- `519ce90` adds instructor search and the All videos shortcut. Updated the unpacked installation in place after fresh exports of both libraries. The extension ID and permissions are unchanged. The manifest still says 1.1.0 and the release archive is unchanged.
- Dashboard → Review options → Stuck? supports NeetCode videos (default), Search by instructor and All YouTube results. Save video settings applies the preference locally. Saved problem links take priority in the first two modes. See [video help](README.md#video-help).
- Creator-managed collections and subscriptions are [future plans](docs/FUTURE_PLANS.md).

## Verified

- Node 22.23.2 in a separate copy. The full check passed typecheck, lint, 81 TypeScript tests, 16 Python tests, build, offline Chromium and mock sync. An additional disposable upgrade preserved the extension ID, history, dates and Unrated plans. Closing without saving kept the prior setting.
- Chrome confirmed the reload. Verified that history and plan counts matched the exports, the All videos link appeared, NeetCode remained selected and both sync connections stayed disconnected.

## Next step

Live playback and YouTube search ranking remain untested. Use [the checklist](REVIEW_CHANGES.md) for further live checks in a disposable profile. Choose a new version before packaging a release.

## Boundaries

Build and test in a disposable copy because `dist/` is live. Keep review data private and sync disconnected. Export both libraries before an authorized update. Do not publish or reload without approval.
