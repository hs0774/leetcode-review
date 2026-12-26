# Future plans

## Manual video curation

Expand direct coverage for Greg Hogg, take U forward and NeetCode in batches. Use [Claude’s curation brief and progress log](VIDEO_CURATION.md) when the next channel pass is assigned. Prefer the newest verified explanation for each instructor and problem. Keep YouTube search for gaps so the learner decides what to watch.

## Community Favorites

Proposed setting under **Review options → Stuck?**, off by default. When Greg Hogg, take U forward and NeetCode all lack a verified explanation for a problem, another creator may have a particularly helpful walkthrough. Revisit this feature once the [candidate queue](VIDEO_CURATION.md#community-favorites-review-queue) contains explanations the maintainers have reviewed and approved.

A learner who opts in could open a clearly labeled **Community Favorite** by clicking **Stuck?** for a confirmed gap. Keep personal links and verified instructor matches ahead of community picks. If coverage is uncertain, the option is off or no approved pick exists, keep YouTube search. **All videos** and **All YouTube results** always remain searches.

Popularity and specific praise can help identify candidates. A maintainer must verify the exact problem, solution correctness and teaching quality before any video can be offered. Recheck the gap before publication and retire the community fallback if one of the three instructors covers it.

## Creator-maintained video collections for Ordinary Infinity

Let instructors publish importable collections that pair public problem links with their own explanation videos. A learner could subscribe to a favorite teacher's collection in Revisit. The creator could fill gaps, add new problems and replace outdated videos for everyone following that collection.

This would give learners more one-click explanations without requiring Ordinary Infinity to maintain every channel's catalog. Revisit the idea when learners repeatedly save links for the same instructor or creators want to share a collection. Start with a user-initiated import and preview before considering subscriptions. Preserve personal link choices and keep review history private.

For now, [video help](../README.md#video-help) supports direct links for known instructors, instructor searches, general YouTube results and saved links per problem.

## Random practice with optional constraints

Offer an opt-in practice session for learners who want to recognize a problem without knowing which topic comes next. Keep scheduled reviews and their order intact. Revisit this when learners want extra practice beyond the due queue and the available problem catalog has reliable topic and difficulty labels.

Choose a session length and one pool.

- **Pure random** gives each distinct eligible problem an equal chance across the available catalog. Show the catalog size and coverage up front.
- **Popular LeetCode topics** draws from a curated list of common topics. Show the list and its source so learners can see how popularity was defined.
- **Topics I’ve covered** uses topics with at least one actual review assessment. Include other problems in those topics. An imported Unrated plan alone does not establish practice or mastery. If there are no covered topics, offer another pool.

For any pool, allow unrestricted difficulty, a selection of Easy, Medium and Hard, or a percentage mix totaling 100%. Use the problem’s published difficulty independently of the learner’s personal rating. For example, **25% Easy, 70% Medium and 5% Hard** gives 5 Easy, 14 Medium and 1 Hard in a 20-problem session. For shorter sessions, round to whole problems and show the actual counts before starting.

Check availability after filtering. Draw without replacement, counting a problem tagged with multiple topics only once. If only three Easy problems are available for five Easy slots, show the shortfall. Offer a shorter session, a revised mix or broader topics. Preview any redistribution across allowed difficulties and require the learner to choose it. Never silently repeat problems, include an excluded difficulty or guess an unknown difficulty to fill a quota.

Shuffle the chosen problems and show one at a time. Honor the existing topic and difficulty visibility settings. Drawing, opening, skipping or ending a session leaves due dates and history untouched. Only an explicitly saved assessment goes through the normal review workflow.
