# Claude task brief for Revisit video curation

When assigned a catalog pass, manually expand **Stuck?** coverage for LeetCode. Work in batches so the next pass can pick up where you stopped. The learner should get a direct explanation only when the problem and instructor match.

## Channels and progress

Use the official Videos pages below. The table tracks manual passes only. Revisit already ships a NeetCode index and a Greg Hogg link for Two Sum.

| Channel | Newest checked upload | Oldest checked upload in continuous pass | Next step |
| --- | --- | --- | --- |
| [Greg Hogg](https://www.youtube.com/@GregHogg/videos) | — | — | Start at Latest |
| [take U forward](https://www.youtube.com/@takeUforward/videos) | — | — | Start at Latest |
| [NeetCode](https://www.youtube.com/@NeetCode/videos) | — | — | Start at Latest |

1. Select **Latest** and work from newest to oldest. On subsequent passes check new uploads back to the previous newest ID, then resume just below the oldest checked ID. Use video IDs and publication dates as bookmarks. A search hit alone does not advance the continuous pass.
2. Open each candidate. Verify the channel, publication date and exact LeetCode problem using its number, canonical problem link, title and explanation as available. Distinguish variants such as Two Sum and Two Sum II. A topic mention, playlist or ambiguous title is insufficient.
3. Match by **instructor and canonical LeetCode slug**. Use the existing NeetCode aliases for equivalent problems. For an unlisted pair, add the verified YouTube ID. For an existing pair, skip identical IDs. For different IDs, compare the actual publication dates on both watch pages, including older entries without dates in the index. Replace only with a strictly newer, verified explanation. Keep the current link on ties or uncertain dates and flag uncertainties for review. Never overwrite another instructor’s entry or a learner’s personal link.
4. After each batch, look for gaps. Compare covered slugs with the available problem list and check each channel for missed titles using the problem number, exact title and aliases. Record what was checked so a later pass can prioritize unsearched pairs. Keep incomplete checks distinct from verified gaps.
5. If none of the three has a verified explanation, leave the problem unmapped. **Stuck?** should open YouTube search. Never auto-open the top result or add an unrelated creator to fill a gap. Preserve the chosen instructor’s search fallback and the unrestricted **All videos** link. A learner can still save a personal link.

## Where to work

- Follow [AGENTS.md](../AGENTS.md) and [HANDOFF.md](../HANDOFF.md). Use the existing [video index](../src/integration/video-index.ts) and [link selection](../src/integration/videos.ts). Keep only public IDs in the index and preserve attribution. Add instructor names and handles only for verified channels. Avoid new extension permissions, scraping or background requests.
- Update [video tests](../checks/video.check.ts), [Chromium checks](../checks/reviews.mjs) and [coverage notes](../README.md#video-help) when coverage changes. Keep regression cases for direct matches, aliases, unknown problems, similar titles, saved links and general search. Run `npm run check` with Node 22.23.2 in a disposable copy. The normal build writes to the installed `dist/`.
- At each stopping point, update the table and the batch log below. Record the channel, range checked, number added, replaced, unchanged and unresolved, and the next action. For replacements include both IDs and publication dates. Keep personal data out of the log.

## Batch log

No manual channel pass recorded yet. Use one entry per batch.

| Date and channel | Range checked | Added / replaced / unchanged / unresolved | Replacement evidence | Gaps checked and next step |
| --- | --- | --- | --- | --- |
