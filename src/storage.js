import { day } from "./domain.js";
const key = "sophia.v1";
export function save(state, storage = localStorage) {
  storage.setItem(key, JSON.stringify(state));
  return state;
}
export function load(storage = localStorage) {
  const value = storage.getItem(key);
  if (value) return JSON.parse(value);
  const tasks = [
    { id: "lecture", elementId: "study", action: "Attend design class" },
    { id: "sport", elementId: "club", action: "Join volleyball practice" },
  ].map((t) => ({ ...t, duration: 60, done: false, example: true }));
  return save(
    {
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
