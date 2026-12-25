import { checkFamilies, taskTree } from "./subtasks.js";
import { day, durationOK, fits, priorities, schedule, validDeadline } from "./domain.js";

const timeNow = now => now.getHours() * 60 + now.getMinutes();
const same = (a, b) => a?.date === b?.date && a?.start === b?.start;
const passed = (slot, now) => slot.date < day(now) ||
  (slot.date === day(now) && slot.start <= timeNow(now));

function eligible(state, task, tree = taskTree(state)) {
  return task && !task.done && !tree.children.has(task.id) && !tree.archived(task) &&
    validDeadline(task.deadline) && durationOK(task.duration) && task.id !== state.focus?.active?.taskId;
}

export function candidates(state, now = new Date()) {
  const blocks = new Map(state.blocks.map(b => [b.taskId, b]));
  const tree = checkFamilies(state);
  return state.tasks.filter(task => eligible(state, task, tree)).map(task => {
    const block = blocks.get(task.id);
    const issue = !block ? "Unscheduled"
      : !validDeadline(block.date) ? "Invalid day"
      : passed(block, now) ? "Start passed"
      : block.date > task.deadline ? "After deadline"
      : !fits(schedule(state, block.date, task.id), block.start, task.duration) ? "Conflict" : "";
    return { task, block, issue, ...(task.parentId && { parent: tree.root(task) }) };
  }).sort((a, b) => Boolean(b.issue) - Boolean(a.issue) ||
    priorities.indexOf(b.task.priority) - priorities.indexOf(a.task.priority) ||
    a.task.deadline.localeCompare(b.task.deadline));
}

// The first empty full day always fits, so even a distant deadline is bounded.
export function suggest(state, choice, now = new Date()) {
  const { task, block } = choice;
  if (!eligible(state, task)) return;
  for (let offset = 0; offset <= state.blocks.length + 1; offset++) {
    const date = day(now, offset);
    if (date > task.deadline) break;
    const slot = suggestOn(state, choice, date, now);
    if (slot) return slot;
  }
}

export function suggestOn(state, { task, block }, date, now) {
  if (!validDeadline(date) || date < day(now) || date > task.deadline) return;
  const busy = schedule(state, date, task.id);
  const first = date !== day(now) ? 480 : Math.max(480, timeNow(now) + 1);
  let fallback;
  for (let start = first; start + task.duration <= 1200; start++) {
    const slot = { date, start };
    if (same(block, slot) || !fits(busy, start, task.duration)) continue;
    if (task.priority === "high" || start % 15 === 0) return slot;
    fallback ??= slot;
  }
  if (fallback) return fallback;
}

export function problem(state, choice, slot, now = new Date(), restoreIssue = "") {
  const { task, block } = choice;
  if (!validDeadline(slot.date) || !Number.isInteger(slot.start)) return "Choose a date and time.";
  if (restoreIssue !== "Start passed" && passed(slot, now)) return "This time has passed. Choose a future start.";
  if (restoreIssue !== "After deadline" && slot.date > task.deadline) return "Choose a day on or before the deadline.";
  if (same(block, slot)) return "Already scheduled here. Choose a different time.";
  if (slot.start < 480 || slot.start + task.duration > 1200) return "Stay within 08:00–20:00.";
  const conflict = schedule(state, slot.date, task.id).find(b => !fits([b], slot.start, task.duration));
  return conflict ? "Conflicts with " + conflict.task.action + "." : "";
}

function checkSelection(state, task, expected, parent) {
  const matches = state.tasks.filter(t => t.id === task.id);
  const blocks = state.blocks.filter(b => b.taskId === task.id);
  const tree = checkFamilies(state);
  if ((task.parentId && JSON.stringify(tree.root(task)) !== JSON.stringify(parent)) ||
      matches.length !== 1 || !eligible(state, matches[0], tree) || blocks.length > 1 ||
      JSON.stringify(matches[0]) !== JSON.stringify(task) ||
      JSON.stringify(blocks[0]) !== JSON.stringify(expected))
    throw Error("Task or schedule changed. Refresh the suggestion.");
}

export function confirmSlot(state, choice, slot, now = new Date()) {
  const { task, block } = choice;
  checkSelection(state, task, block, choice.parent);
  const error = problem(state, choice, slot, now);
  if (error) throw Error(error);
  const next = { ...block, taskId: task.id, date: slot.date, start: slot.start };
  return { ...state, blocks: block
    ? state.blocks.map(b => b.taskId === task.id ? next : b)
    : [...state.blocks, next] };
}

export function undoSlot(state, { task, block, applied, issue, restoreOriginal, parent }, now = new Date()) {
  checkSelection(state, task, applied, parent);
  if (!applied) throw Error("No change to undo.");
  if (block) {
    const error = problem(state, { task, block: applied }, block, now, restoreOriginal ? issue : "");
    if (error) throw Error(error);
  }
  return { ...state, blocks: block
    ? state.blocks.map(b => b.taskId === task.id ? block : b)
    : state.blocks.filter(b => b.taskId !== task.id) };
}
