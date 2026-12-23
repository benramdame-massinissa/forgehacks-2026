import { day, elements, normalizeFocus } from "./domain.js";
const key = "sophia.v1";
export function save(state, storage = localStorage) {
  storage.setItem(key, JSON.stringify(state));
  return state;
}
export function load(storage = localStorage, initialize = true) {
  const value = storage.getItem(key);
  if (value) {
    const state = JSON.parse(value);
    if (!Array.isArray(state.elements)) {
      state.elements = structuredClone(elements);
      if (initialize) save(state, storage);
    }
    // Upgrade focus lazily so rejected actions never need a migration write.
    return { ...state, focus: normalizeFocus(state.focus) };
  }
  if (!initialize) throw Error("Planner unavailable. Reload to continue.");
  const tasks = [
    { id: "lecture", elementId: "study", action: "Attend design class" },
    { id: "sport", elementId: "club", action: "Join volleyball practice" },
  ].map((t) => ({ ...t, duration: 60, done: false, example: true }));
  return save(
    {
      elements: structuredClone(elements),
      focus: normalizeFocus(),
      tasks,
      blocks: tasks.map((t, i) => ({
        taskId: t.id,
        date: day(),
        start: i ? 1020 : 540,
      })),
    },
    storage,
  );
}

// Preserve legacy fields during targeted updates.
export function updatePlanner(change, storage = localStorage) {
  const raw = storage.getItem(key);
  if (!raw) throw Error("Planner unavailable. Reload to continue.");
  const next = change(JSON.parse(raw));
  if (storage.getItem(key) !== raw) throw Error("Planner changed. Try again.");
  save(next, storage);
  return load(storage, false);
}
export { updatePlanner as updateNotebook };
