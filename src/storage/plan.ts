import { localDay } from "../domain/dates";
import { pending, type Plan, type Unrated } from "../domain/planning";
import type { Library } from "./database";

export const planKey = "revisitReviewPlan";

export async function loadPlan(): Promise<Plan> {
  const data = await chrome.storage.local.get<{ [planKey]?: Plan }>(planKey);
  return data[planKey] ?? { order: {}, unrated: [] };
}

// All dashboard windows, popups and the alarm worker share this extension lock.
// No planner operation writes to IndexedDB or the sync configuration.
export function changePlan<T>(edit: (plan: Plan) => T | Promise<T>) {
  return navigator.locks.request(planKey, async () => {
    const plan = await loadPlan();
    const result = await edit(plan);
    const day = localDay();
    for (const date of Object.keys(plan.order))
      if (date < day) delete plan.order[date];
    if (plan.session && plan.session.day !== day) delete plan.session;
    await chrome.storage.local.set({ [planKey]: plan });
    return result;
  });
}

export async function planItems(db: Library, plan: Plan) {
  const problems = await db.problems();
  return [...problems, ...pending(plan, problems)];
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
