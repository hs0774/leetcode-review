# Handoff

**Active:** none
**Last updated:** 2026-12-25 18:45 EST by Codex

## State

- `28dfe3d` adds per-site GitHub visibility checks and explicit consent for public archives.
- `60ea800` adds optional Submit prompts, scheduled daily reviews, ordering, Skip, Resume, local import and separate Unrated backups.
- `50e4605` adds the Ordinary Infinity credit to the popup, dashboard and README.
- These are source changes. The release archive and installed extension were left unchanged. The manifest still says 1.1.0.

## Verified

- Node 22.23.2 in a disposable copy. The full `npm run check` passed, including typecheck, lint, 65 TypeScript tests, 16 Python tests, production build, offline Chromium and mock sync.
- Inspected both extension surfaces. A two-line problem title, the Save button and footer fit the 398 × 600 test viewport.

## Next step

Use [the checklist](REVIEW_CHANGES.md) to verify real site controls and Chrome permission prompts in a separate test profile when authorized. Live GitHub sync is untested. Choose a new version before packaging a release.

## Boundaries

- Use a disposable copy for builds and Chromium checks. The installed extension may use `dist/`.
- Keep personal data out of this public repository. Keep scheduling and append-only history unchanged.
