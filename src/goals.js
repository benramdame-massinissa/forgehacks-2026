import { day, validDeadline } from "./domain.js";
import { archivedElement, checkMilestones, goalWindow, milestoneLinks } from "./milestones.js";
import { taskTree } from "./subtasks.js";

// Keep the v1 primary slot as the single source of truth. Moving the whole
// record between slots keeps first actions and milestones with their goal.
export function goals(state) {
  if (!state.goal) return [];
  return [state.goal, ...(state.cycle?.otherGoals ?? [])];
}

// A legacy first action already has a permanent ID, unique within this planner.
// Reading or exporting a legacy planner never needs a migration write.
export const goalId = goal => goal.id ?? goal.firstTaskId;
export const linkedTasks = goal => goal.firstTaskId
  ? [goal.firstTaskId, ...(goal.taskIds ?? [])] : goal.taskIds ?? [];

const validId = id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
const record = (obj, keys) => obj && typeof obj === "object" && !Array.isArray(obj) &&
  Object.keys(obj).every(k => keys.includes(k));
const legacyKeys = ["objective", "endDate", "firstTaskId", "milestones"];
const goalKeys = [...legacyKeys, "id", "area", "taskIds", "elementIds", "archived"];

function checkLinks(ids, index) {
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length ||
      ids.some(id => !validId(id) || !index.has(id))) throw Error("Duplicate or missing goal link.");
}

export function checkGoals(state, strictLegacy = false) {
  const { goal, cycle } = state;
  if (!("cycle" in state)) {
    checkMilestones(state);
    // Older local planners can contain an undated goal. Keep it readable
    // without inventing a deadline. Backups retain their stricter v1 rules.
    if (goal && ["id", "taskIds", "elementIds", "area", "archived"].some(k => Object.hasOwn(goal, k)))
      throw Error("Missing goal cycle.");
    if (!strictLegacy || !("goal" in state)) return;
    if (!record(goal, legacyKeys) || typeof goal.objective !== "string" || !goal.objective.trim() ||
        !validDeadline(goal.endDate) || !state.tasks.some(t => t.id === goal.firstTaskId && !t.parentId))
      throw Error("Invalid goal, end date or first task link.");
    return;
  }
  if (!record(cycle, ["startDate", "endDate", "vision", "otherGoals"]) ||
      !validDeadline(cycle.startDate) || goalWindow(cycle.endDate)?.start !== cycle.startDate ||
      !Array.isArray(cycle.otherGoals) || !goal || goal.archived ||
      ("onboarding" in state && state.onboarding !== "confirmed"))
    throw Error("Invalid 12-week cycle or missing primary goal.");
  if (typeof cycle.vision !== "string" || cycle.vision.length > 600 || cycle.vision !== cycle.vision.trim())
    throw Error("Enter a vision up to 600 characters.");
  const ids = new Set(), names = new Set();
  const tasks = new Map(state.tasks.map(t => [t.id, t]));
  const elements = new Set(state.elements.map(e => e.id));
  for (const g of goals(state)) {
    if (!record(g, goalKeys) || !validId(g.id) || ids.has(g.id) || g.endDate !== cycle.endDate ||
        ("archived" in g && g.archived !== true) || typeof g.area !== "string" ||
        g.area.trim() !== g.area || g.area.length > 60 || /[\r\n]/.test(g.area))
      throw Error("Invalid or duplicate goal, area or deadline.");
    ids.add(g.id);
    if (typeof g.objective !== "string" || !g.objective.trim()) throw Error("Enter a measurable goal.");
    const key = g.objective.trim().toLowerCase();
    if (names.has(key)) throw Error("This goal already exists. Choose a different outcome.");
    names.add(key);
    checkLinks(g.taskIds, tasks);
    checkLinks(g.elementIds, elements);
    if ("firstTaskId" in g && (!tasks.has(g.firstTaskId) || tasks.get(g.firstTaskId).parentId ||
        g.taskIds.includes(g.firstTaskId))) throw Error("Invalid first action link.");
    checkMilestones({ ...state, goal: g });
  }
}

function checked(state) {
  checkGoals(state);
  return state;
}

function upgrade(state) {
  if (state.cycle) return state;
  const { goal } = state;
  const dates = goalWindow(goal?.endDate);
  if (!dates || !goal.firstTaskId) throw Error("A saved deadline and first action are needed for this older goal.");
  return checked({ ...state,
    goal: { ...goal, id: goalId(goal), area: "", taskIds: [], elementIds: [] },
    cycle: { startDate: dates.start, endDate: dates.end, vision: "", otherGoals: [] },
  });
}

export function setVision(state, vision) {
  const current = upgrade(state);
  return checked({ ...current, cycle: { ...current.cycle, vision: vision.trim() } });
}

function details(state, { objective, area, taskIds, elementIds }, previous) {
  const tree = taskTree(state);
  const elements = new Map(state.elements.map(e => [e.id, e]));
  for (const id of taskIds)
    if (!previous?.taskIds.includes(id) && (!tree.tasks.has(id) || tree.archived(tree.tasks.get(id))))
      throw Error("Choose an available task.");
  for (const id of elementIds)
    if (!previous?.elementIds.includes(id) && (!elements.has(id) || archivedElement(elements.get(id))))
      throw Error("Choose an active PARA element.");
  return { objective: objective.trim(), area: area.trim(), taskIds: [...taskIds], elementIds: [...elementIds] };
}

export function addGoal(state, id, draft, now = new Date()) {
  const fields = details(state, draft);
  if (!state.goal) {
    if (state.cycle || state.onboarding === "confirmed") throw Error("Check the existing cycle.");
    const endDate = day(now, 84);
    return checked({ ...state, onboarding: "confirmed", goal: { id, ...fields, endDate },
      cycle: { startDate: day(now), endDate, vision: (draft.vision ?? "").trim(), otherGoals: [] } });
  }
  const current = upgrade(state);
  const { cycle } = current;
  const goal = { id, ...fields, endDate: cycle.endDate };
  return checked({ ...current, cycle: { ...cycle, otherGoals: [...cycle.otherGoals, goal] } });
}

export function editGoal(state, id, draft) {
  const current = upgrade(state);
  const goal = goals(current).find(g => g.id === id);
  if (!goal || goal.archived) throw Error("Goal unavailable.");
  const edited = { ...goal, ...details(current, draft, goal) };
  if (goal === current.goal) return checked({ ...current, goal: edited });
  return replaceOther(current, goal, edited);
}

function replaceOther(state, previous, next) {
  const otherGoals = state.cycle.otherGoals.map(g => g === previous ? next : g);
  return checked({ ...state, cycle: { ...state.cycle, otherGoals } });
}

export function choosePrimary(state, id) {
  const selected = state.cycle?.otherGoals.find(g => g.id === id && !g.archived);
  if (!selected) throw Error("Choose an active goal.");
  return replaceOther({ ...state, goal: selected }, selected, state.goal);
}

export function archiveGoal(state, id, archive) {
  const goal = state.cycle?.otherGoals.find(g => g.id === id);
  if (!goal || !!goal.archived === archive) throw Error("Choose a different primary before archiving.");
  const { archived, ...active } = goal;
  return replaceOther(state, goal, archive ? { ...goal, archived: true } : active);
}

// Direct links never expand PARA membership, repeat series or task families.
export function workLabels(state, field) {
  const result = new Map();
  function add(id, label) {
    if (!result.has(id)) result.set(id, []);
    result.get(id).push(label);
  }
  for (const goal of goals(state)) {
    for (const id of field === "taskIds" ? linkedTasks(goal) : goal.elementIds ?? [])
      add(id, (goal.archived ? "Archived goal" : "Goal") + " · " + goal.objective);
    for (const [id, titles] of milestoneLinks({ goal }, field))
      for (const title of titles) add(id, "Milestone · " + title);
  }
  return result;
}
