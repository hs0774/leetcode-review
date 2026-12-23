# Revisit

- Build a small, shippable Chrome extension. Keep this project independent of its parent and siblings. No scope expansion or commits without explicit approval.
- Prefer local storage, minimal permissions and user-invoked access. Keep platform handling separate from learning logic. Only explicitly opted-in per-site GitHub sync may read acceptance signals and signed-in submission history. Keep ratings and notes local. No other scraping, speculative AI, ML or telemetry.
- Completion is not mastery. Each new assessment is evidence. Preserve append-only observations and use the latest demonstrated fluency. Snooze changes only the operational due date.
- Keep scheduling deterministic, explainable and thoroughly tested. Keep patterns out of the review queue.
- Surface consequential decisions and tradeoffs. Ask before changing learning, privacy or restore semantics.
- Use Node 22.23.2. Run `npm run check` from this directory. Validate both extension surfaces in Chromium.

## Keep the scope small

- Define what “done” looks like for the current goal. Favor finishing and
  testing it before adding another feature or starting another project.
- When either of us suggests expanding scope, push back briefly. Explain
  what it would delay and recommend the smallest useful next step.
- Record deferred ideas in `docs/FUTURE_PLANS.md` (create on first use).
  Merge duplicates, note why each idea matters and when to revisit it,
  and tell the user where you saved it.
- Continue the agreed work, including necessary fixes and tests. Defer new
  features and speculative infrastructure unless the user explicitly changes
  priorities. Preserve existing approval requirements.
