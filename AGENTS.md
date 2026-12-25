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

## Shared handoff between Codex and Claude

Codex and Claude both work in this folder. Neither can see the other's chats,
so anything the next agent needs must be in these files or in Git.

- **Starting:** read `HANDOFF.md`, then run `git status` and `git log -5`.
  If they disagree with the note, trust the files, tell the user what differs
  and correct the note. The last session may have hit a usage limit before
  updating it.
- **Claiming:** one agent edits this folder at a time. If **Active** names the
  other agent, ask the user before editing. Otherwise put your name, the time
  and the task there. To work in parallel, use a separate Git worktree and
  branch.
- **While working:** update `HANDOFF.md` after each meaningful step, not only at
  the end.
- **Stopping:** record what changed, what was tested and the result, what is
  unfinished and the exact next step. Set **Active** to none.
- Never revert, overwrite or commit the other agent's uncommitted work without
  the user's approval. All commit and push rules in this file still apply.
- Keep `HANDOFF.md` under about 40 lines by replacing old notes. It covers work
  in progress only. Lasting facts and decisions belong in `README.md` and `docs/FUTURE_PLANS.md`. Never put
  secrets or private data in it.
