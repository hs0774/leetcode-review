import { localDay } from "../domain/dates";
import { labelSchema, sameLabels, type ProblemLabels, type ProblemDetails } from "../domain/model";
import { pending, videoChoice, type Plan, type Unrated, type VideoChoice } from "../domain/planning";
import type { Library } from "./database";

export const planKey = "revisitReviewPlan";

export async function loadPlan(): Promise<Plan> {
  const data = await chrome.storage.local.get<{ [planKey]?: Plan }>(planKey);
  return data[planKey] ?? { order: {}, unrated: [] };
}

// All dashboard windows, popups and the alarm worker share this extension lock.
// No planner operation writes to IndexedDB or the sync configuration.
function writePlan<T>(edit: (plan: Plan) => T | Promise<T>) {
  return navigator.locks.request(planKey, async () => {
    const plan = await loadPlan();
    const result = await edit(plan);
    await chrome.storage.local.set({ [planKey]: plan });
    return result;
  });
}

export function changePlan<T>(edit: (plan: Plan) => T | Promise<T>) {
  return writePlan(async plan => {
    const result = await edit(plan);
    const day = localDay();
    for (const date of Object.keys(plan.order))
      if (date < day) delete plan.order[date];
    if (plan.session && plan.session.day !== day) delete plan.session;
    return result;
  });
}

// A video preference write should never prune review order or session data.
export function setVideoChoice(expected: VideoChoice, next: VideoChoice) {
  return writePlan(plan => {
    if (JSON.stringify(videoChoice(plan.videoChoice)) !== JSON.stringify(expected))
      throw new Error("Video preference changed. Reopen Review options.");
    if (next === "neetcode") delete plan.videoChoice;
    else plan.videoChoice = next;
  });
}

export function savedVideoId(plan: Plan, slug: string) {
  const ids = plan.videoIds;
  return ids && Object.hasOwn(ids, slug) ? ids[slug] : undefined;
}

export function setVideoId(slug: string, expected: string | undefined, id?: string) {
  return writePlan(plan => {
    if (savedVideoId(plan, slug) !== expected)
      throw new Error("Video changed. Reopen the video editor.");
    if (id) {
      plan.videoIds ??= {};
      plan.videoIds[slug] = id;
    } else if (plan.videoIds) {
      delete plan.videoIds[slug];
      if (!Object.keys(plan.videoIds).length) delete plan.videoIds;
    }
  });
}

export async function planItems(db: Library, plan: Plan) {
  const problems = await db.problems();
  return [...problems, ...pending(plan, problems)];
}

export function editDraftLabels(db: Library, expected: Unrated, input: ProblemLabels) {
  const labels = labelSchema.parse(input);
  return changePlan(async plan => {
    const item = plan.unrated.find(p => p.slug === expected.slug);
    if (!item || !sameLabels(item, expected) ||
        (await db.problems()).some(p => p.slug === expected.slug))
      throw new Error("Plan changed. Reopen the label editor.");
    Object.assign(item, labels);
  });
}

// A first rating must not silently overwrite labels edited in another window.
export function withCurrentDraft<T>(expected: ProblemDetails, save: () => Promise<T>) {
  return navigator.locks.request(planKey, async () => {
    const item = (await loadPlan()).unrated.find(p => p.slug === expected.slug);
    if (item && (!sameLabels(item, expected) || item.title !== expected.title))
      throw new Error("Plan changed. Reopen the assessment.");
    return save();
  });
}

export async function missingUnrated(db: Library, plan: Plan, selected: Unrated[]) {
  const known = new Set((await planItems(db, plan)).map(p => p.slug));
  return selected.filter(item => {
    if (known.has(item.slug)) return false;
    known.add(item.slug);
    return true;
  });
}

export function addUnrated(db: Library, selected: Unrated[]) {
  // Recheck after preview under the same lock as edits. Imports must leave
  // settings, sessions and ordering untouched, including on a duplicate retry.
  return navigator.locks.request(planKey, async () => {
    const plan = await loadPlan();
    const additions = await missingUnrated(db, plan, selected);
    if (additions.length) {
      plan.unrated = plan.unrated.concat(additions);
      await chrome.storage.local.set({ [planKey]: plan });
    }
    return additions.length;
  });
}
