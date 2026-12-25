import { captureElements, clock, day, fits, validDeadline } from "./domain.js";
import { taskTree } from "./subtasks.js";

const minute = 60000;
const idOK = id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
const instant = n => Number.isSafeInteger(n) && n >= -62135596800000 && n < 253402300800000;

// One occurrence owns at most one reminder. Calendar links use taskId, including
// legacy blocks without an ID. Never pick an arbitrary match from ambiguous data.
export function targets(state) {
  const tree = taskTree(state);
  const owners = new Set(captureElements(state).map(e => e.id));
  const links = new Map(), result = new Map(), seen = new Set();
  for (const b of state.blocks) links.set(b.taskId, links.has(b.taskId) ? null : b);
  for (const task of state.tasks) {
    const id = task.id;
    if (seen.has(id)) {
      result.delete(id);
      continue;
    }
    seen.add(id);
    if (!idOK(id) || task.done !== false || tree.archived(task) || !owners.has(task.elementId)) continue;
    const block = links.get(id);
    const start = block && validDeadline(block.date) && fits([], block.start, task.duration)
      ? block.date + "T" + clock(block.start) : null;
    const deadline = validDeadline(task.deadline) ? task.deadline + "T09:00" : null;
    result.set(id, { title: tree.title(task), start, deadline });
  }
  return result;
}

export function localTime(value) {
  const date = new Date(value);
  if (!validDeadline(value.slice(0, 10)) || localInput(date) !== value)
    throw Error("Choose a valid local time. That minute may be skipped by a clock change.");
  return date.getTime();
}

export function localInput(date) {
  return day(date) + "T" + clock(date.getHours() * 60 + date.getMinutes());
}

function linked(r, target) {
  return target && (r.mode === "fixed" || target[r.mode]);
}

export function checkReminders(state) {
  if (!Object.hasOwn(state, "reminders")) return;
  if (!Array.isArray(state.reminders)) throw Error("Invalid reminders list.");
  const available = targets(state), ids = new Set(), tasks = new Set();
  for (const r of state.reminders) {
    if (!r || typeof r !== "object" || Array.isArray(r) || !idOK(r.id) || !idOK(r.taskId) ||
        ids.has(r.id) || tasks.has(r.taskId)) throw Error("Invalid or duplicate reminder.");
    ids.add(r.id);
    tasks.add(r.taskId);
    const fixed = r.mode === "fixed";
    const fields = ["id", "taskId", "mode", fixed ? "at" : "offset", "snoozedUntil", "acknowledgedAt"];
    if (Object.keys(r).some(k => !fields.includes(k)) ||
        (fixed ? !instant(r.at) || r.at % minute !== 0 :
          !["start", "deadline"].includes(r.mode) || !Number.isInteger(r.offset) || r.offset < 0 || r.offset > 10080) ||
        ("acknowledgedAt" in r && (!instant(r.acknowledgedAt) || "snoozedUntil" in r)) ||
        ("snoozedUntil" in r && !instant(r.snoozedUntil)))
      throw Error("Invalid reminder time or status.");
    if (!linked(r, available.get(r.taskId))) throw Error("Missing or inactive reminder task, deadline or block.");
  }
}

// Only reconcile previously validated reminders carried through a planner edit.
// Imports and newly supplied records must pass validation without silent repairs.
export function reconcileReminders(before, next) {
  if (!before.reminders?.length || before.reminders !== next.reminders) return next;
  const available = targets(next);
  const reminders = next.reminders.filter(r => linked(r, available.get(r.taskId)));
  return reminders.length === next.reminders.length ? next : { ...next, reminders };
}

export function occurrence(r, target, now = Date.now()) {
  const at = r.mode === "fixed" ? r.at : new Date(target[r.mode]).getTime() - r.offset * minute;
  const due = r.snoozedUntil ?? at;
  const status = "acknowledgedAt" in r ? "Acknowledged" : due > now ?
    ("snoozedUntil" in r ? "Snoozed" : "Upcoming") : now - due < minute ? "Due now" : "Overdue";
  return { r, target, due, status, ready: due <= now && !("acknowledgedAt" in r) };
}

export function remindersFor(state, now = Date.now()) {
  if (!state.reminders?.length) return [];
  const available = targets(state);
  return state.reminders.map(r => occurrence(r, available.get(r.taskId), now))
    .sort((a, b) => a.due - b.due);
}

export function respond(state, id, action, now = Date.now()) {
  const item = remindersFor(state, now).find(row => row.r.id === id);
  if (!item) throw Error("Reminder changed. Check the list again.");
  if (action === "delete") return { ...state, reminders: state.reminders.filter(r => r.id !== id) };
  if (!item.ready || !["snooze", "acknowledge"].includes(action)) throw Error("This reminder is no longer due.");
  const { snoozedUntil, ...base } = item.r;
  const patch = action === "snooze" ? { snoozedUntil: now + 10 * minute } : { acknowledgedAt: now };
  return { ...state, reminders: state.reminders.map(r => r.id === id ? { ...base, ...patch } : r) };
}
