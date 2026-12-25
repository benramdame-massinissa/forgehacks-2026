import { day, validDeadline } from "./domain.js";
import { taskTree } from "./subtasks.js";

// The existing goal deadline is 84 local calendar days after confirmation.
// Use UTC only as a numbering system for date strings, never for "today".
export function goalWindow(end) {
  if (!validDeadline(end)) return null;
  const start = new Date(Date.parse(end) - 84 * 86400000).toISOString().slice(0, 10);
  return { start, end };
}

export function cycle(end, now = new Date()) {
  const window = goalWindow(end);
  if (!window) return "";
  const today = day(now);
  if (today < window.start) return "Starts " + window.start;
  if (today === end) return "Due today";
  if (today > end) return "Cycle ended";
  const left = (Date.parse(end) - Date.parse(today)) / 86400000;
  return "Week " + (1 + Math.floor((84 - left) / 7)) + " of 12 · " +
    left + (left === 1 ? " day" : " days") + " left";
}

const fields = ["id", "title", "due", "completedOn", "taskIds", "elementIds"];
const validId = id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id);

function checkLinks(ids, available) {
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length ||
      ids.some(id => !validId(id) || !available.has(id)))
    throw Error("Duplicate or missing milestone link.");
}

export function checkMilestones({ goal, tasks, elements }) {
  if (!goal || !Object.hasOwn(goal, "milestones")) return;
  const window = goalWindow(goal.endDate);
  if (!window || !Array.isArray(goal.milestones)) throw Error("Invalid goal milestones.");
  const ids = new Set();
  const taskIds = new Set(tasks.map(t => t.id));
  const elementIds = new Set(elements.map(e => e.id));
  for (const m of goal.milestones) {
    if (!m || !validId(m.id) || ids.has(m.id) || Object.keys(m).some(k => !fields.includes(k)))
      throw Error("Invalid or duplicate milestone.");
    ids.add(m.id);
    if (typeof m.title !== "string" || !m.title || m.title.trim() !== m.title ||
        /[\r\n]/.test(m.title) || m.title.length > 120)
      throw Error("Enter a milestone title up to 120 characters.");
    if (!validDeadline(m.due) || m.due < window.start || m.due > window.end)
      throw Error("Choose a milestone date from " + window.start + " through " + window.end + ".");
    if ("completedOn" in m && !validDeadline(m.completedOn))
      throw Error("Invalid milestone completion date.");
    checkLinks(m.taskIds, taskIds);
    checkLinks(m.elementIds, elementIds);
  }
}

function replace(state, milestones) {
  const next = { ...state, goal: { ...state.goal, milestones } };
  checkMilestones(next);
  return next;
}

export function addMilestone(state, id, draft) {
  const { title, due, taskIds, elementIds } = draft;
  return replace(state, [...(state.goal?.milestones ?? []),
    { id, title: title.trim(), due, taskIds: [...taskIds], elementIds: [...elementIds] }]);
}

function change(state, id, update) {
  const list = state.goal?.milestones ?? [];
  const current = list.find(m => m.id === id);
  if (!current) throw Error("Milestone unavailable. Review the goal again.");
  const next = update(current);
  return replace(state, next ? list.map(m => m === current ? next : m) : list.filter(m => m !== current));
}

export function editMilestone(state, id, { title, due, taskIds, elementIds }) {
  return change(state, id, m => ({ ...m, title: title.trim(), due, taskIds: [...taskIds], elementIds: [...elementIds] }));
}

export function removeMilestone(state, id) {
  return change(state, id, () => null);
}

export function setCompletion(state, id, date) {
  return change(state, id, ({ completedOn, ...rest }) =>
    date === null ? rest : { ...rest, completedOn: date });
}

export const archivedElement = e => e.archived || e.group === "Archives";

export function milestoneProgress(state) {
  const tree = taskTree(state);
  const elements = new Map(state.elements.map(e => [e.id, e]));
  const list = [...(state.goal?.milestones ?? [])].sort((a, b) => a.due.localeCompare(b.due));
  const rows = list.map(m => {
    const tasks = m.taskIds.map(id => tree.tasks.get(id));
    const owners = m.elementIds.map(id => elements.get(id));
    return {
      milestone: m, tasks, owners,
      tasksDone: tasks.filter(t => t.done).length,
      archivedTasks: tasks.filter(tree.archived).length,
      archivedElements: owners.filter(archivedElement).length,
    };
  });
  return { rows, completed: list.filter(m => m.completedOn).length, tree };
}

// Reverse links are derived, never duplicated on task or PARA records.
export function milestoneLinks(state, field) {
  const index = new Map();
  for (const m of state.goal?.milestones ?? []) {
    for (const id of m[field]) {
      if (!index.has(id)) index.set(id, []);
      index.get(id).push(m.title);
    }
  }
  return index;
}
