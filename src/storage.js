import { checkMilestones } from "./milestones.js";
import { checkReminders, reconcileReminders } from "./reminders.js";
import { checkFamilies } from "./subtasks.js";
import { tagIndex } from "./tags.js";
import { day, elements, normalizeFocus } from "./domain.js";
export const demoKey = "sophia.demo.v1";
export const modeKey = "sophia.workspace";
// Pin the namespace for this document, including pending asynchronous edits.
function readMode() {
  try {
    return typeof window !== "undefined" && window.sessionStorage.getItem(modeKey) === "demo";
  } catch {
    return null;
  }
}
export const inDemo = readMode();
export const personalKey = "sophia.v1";
export const key = inDemo ? demoKey : personalKey;

export function save(state, storage = localStorage) {
  tagIndex(state);
  checkFamilies(state);
  checkReminders(state);
  checkMilestones(state);
  storage.setItem(key, JSON.stringify(state));
  return state;
}
export function load(storage = localStorage, initialize = true) {
  const value = storage.getItem(key);
  if (value) {
    const state = JSON.parse(value);
    tagIndex(state);
    checkFamilies(state);
    checkReminders(state);
    if (!Array.isArray(state.elements)) {
      state.elements = structuredClone(elements);
      if (initialize && !inDemo) save(state, storage);
    }
    checkMilestones(state);
    // Upgrade focus lazily so rejected actions never need a migration write.
    return { ...state, focus: normalizeFocus(state.focus) };
  }
  if (!initialize) throw Error("Planner unavailable. Reload to continue.");
  return save(starterPlanner(), storage);
}

export function starterPlanner() {
  const tasks = [
    { id: "lecture", elementId: "study", action: "Attend design class" },
    { id: "sport", elementId: "club", action: "Join volleyball practice" },
  ].map((t) => ({ ...t, duration: 60, done: false, example: true }));
  return {
    elements: structuredClone(elements),
    focus: normalizeFocus(),
    tasks,
    blocks: tasks.map((t, i) => ({
      taskId: t.id,
      date: day(),
      start: i ? 1020 : 540,
    })),
  };
}

// Preserve legacy fields during targeted updates.
export function updatePlanner(change, storage = localStorage) {
  const raw = readCurrent(storage);
  const state = JSON.parse(raw);
  tagIndex(state);
  checkFamilies(state);
  checkReminders(state);
  checkMilestones(state);
  const next = reconcileReminders(state, change(state));
  if (readCurrent(storage) !== raw) throw Error("Planner changed. Try again.");
  if (next !== state) save(next, storage);
  return load(storage, false);
}
export { updatePlanner as updateNotebook };

// Import and rollback compare the exact saved bytes, before normalizing focus
// or applying migrations. A file's source label never controls the destination.
export function readCurrent(storage = localStorage) {
  if (inDemo === null || readMode() !== inDemo)
    throw Error("Workspace changed. Reload before continuing.");
  const raw = storage.getItem(key);
  if (!raw) throw Error("Saved workspace unavailable. Check storage and reload.");
  return raw;
}

export class VerificationError extends Error {}

export function replaceCurrent(expected, replacement, storage = localStorage) {
  if (readCurrent(storage) !== expected)
    throw Error("Workspace changed. Nothing replaced. Review the current workspace first.");
  if (expected === replacement) return;
  // A single Storage operation is atomic on quota failure. Never compensate
  // with a second write that could clobber a concurrent edit.
  try { storage.setItem(key, replacement); }
  catch { throw Error("Cannot save. Check browser storage permissions and free space."); }
  try {
    if (storage.getItem(key) === replacement) {
      const state = JSON.parse(replacement);
      return { ...state, focus: normalizeFocus(state.focus) };
    }
  } catch { /* The write may have succeeded. Keep the snapshot available. */ }
  throw new VerificationError("Could not verify the saved workspace. Download the previous copy and reload to check.");
}
