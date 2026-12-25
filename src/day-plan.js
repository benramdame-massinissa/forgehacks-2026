import { taskTree } from "./subtasks.js";
import { day, durationOK, fits, priorities, validDeadline } from "./domain.js";
import { candidates, confirmSlot, problem, suggestOn } from "./replan.js";

function order({ task: a }, { task: b }) {
  return a.deadline.localeCompare(b.deadline) ||
    priorities.indexOf(b.priority) - priorities.indexOf(a.priority) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function replaceable(issue) {
  return ["Start passed", "After deadline", "Conflict"].includes(issue);
}

export function planDay(state, date, now, skipped = new Set(), edits = new Map()) {
  const rows = [], excluded = [];
  let remaining = 0;
  const draft = { ...state, blocks: [...state.blocks] };
  const choices = candidates(state, now).sort(order);
  const pinned = new Map();
  for (const choice of choices) {
    const id = choice.task.id;
    const slot = edits.get(id);
    if (!slot || skipped.has(id) || (choice.block && !replaceable(choice.issue)) ||
        state.blocks.filter(b => b.taskId === id).length > 1) continue;
    pinned.set(id, slot);
    if (!problem(state, choice, slot, now)) draft.blocks.push({ ...slot, taskId: id });
  }
  let reserved = pinned.size;
  const tree = taskTree(state);
  const eligible = new Set(choices.map(c => c.task.id));
  for (const task of state.tasks) {
    if (task.done || tree.archived(task) || eligible.has(task.id)) continue;
    const reason = tree.children.has(task.id) ? "Plan its subtasks separately"
      : task.id === state.focus?.active?.taskId ? "Focus in progress"
      : !durationOK(task.duration) ? "Check duration" : "Add a valid deadline";
    excluded.push({ task, reason });
  }
  for (const choice of choices) {
    const { task, block, issue } = choice;
    let reason;
    if (skipped.has(task.id)) reason = "Skipped this session";
    else if (state.blocks.filter(b => b.taskId === task.id).length > 1) reason = "Multiple blocks • Review in Calendar";
    else if (block && !replaceable(issue)) reason = issue ? issue + " • Use Find a better time" : "Already scheduled";
    else if (pinned.has(task.id)) {
      rows.push({ ...choice, slot: pinned.get(task.id), edited: true });
      reserved--;
      continue;
    }
    else if (task.deadline < day(now)) reason = "Deadline passed";
    else if (task.deadline < date) reason = "Due before this day";
    else if (rows.length + reserved >= 5) { remaining++; continue; }
    else {
      const slot = suggestOn(draft, choice, date, now);
      if (slot) {
        rows.push({ ...choice, slot });
        // Keep real blocks busy until an individual move succeeds.
        draft.blocks.push({ ...slot, taskId: task.id });
        continue;
      }
      reason = "No free " + task.duration + "-minute slot on this day";
    }
    excluded.push({ task, reason });
  }
  return { rows, excluded, remaining };
}

export function dayProblem(state, row, rows, now) {
  const error = problem(state, row, row.slot, now);
  if (error) return error;
  const clash = rows.find(other => other !== row && other.slot.date === row.slot.date &&
    Number.isInteger(other.slot.start) &&
    !fits([{ ...other.slot, task: other.task }], row.slot.start, row.task.duration));
  return clash ? "Overlaps the proposal for " + clash.task.action + "." : "";
}

export function approveDay(state, row, rows, now) {
  const next = confirmSlot(state, row, row.slot, now);
  if (row.block) {
    const current = candidates(state, now).find(c => c.task.id === row.task.id);
    if (!replaceable(current?.issue) || current.issue !== row.issue)
      throw Error("Schedule changed. Refresh before replacing a block.");
  }
  const error = dayProblem(state, row, rows, now);
  if (error) throw Error(error);
  return next;
}
