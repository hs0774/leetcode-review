# Handoff

**Active:** none
**Last updated:** 2026-12-25 19:43 EST by Codex

## State

- The installed build was last reported at `d94e905`, with review options, onboarding, GitHub visibility controls and the Ordinary Infinity credit. The manifest is still 1.1.0.
- `48b22e6` adds the topic picker, independent review hints (both off by default) and label editing. The following commit adds one-click problem video help. The installed build and release archive are unchanged.
- The link resolves locally by site and slug. The bundled NeetCode index and 52 aliases only inform links. A saved video ID is a profile-local preference and stays out of review and Unrated backups. Instructor preferences are in [future plans](docs/FUTURE_PLANS.md).

## Verified

- In a separate copy on Node 22.23.2, `npm run check` passed typecheck, lint, 76 TypeScript tests, 16 Python tests, production build, offline Chromium smoke and mocked sync.
- Tested the toolbar click and fallback against intercepted YouTube requests, local overrides, stale edits, reset, unchanged history, schedule and sequence. Inspected both surfaces. A two-line title, video action, Save and footer fit the 398 × 600 popup.

## Next step

Back up reviews and Unrated plans before any authorized installation update. Use [the checklist](REVIEW_CHANGES.md) for live YouTube availability, site controls and Chrome permission prompts in a disposable profile when authorized. Live GitHub sync remains untested. Choose a new version before packaging.

## Boundaries

Use a disposable copy for checks because `dist/` may be in active use. Preserve local data, append-only history and disconnected sync. Do not publish or reload without approval.
