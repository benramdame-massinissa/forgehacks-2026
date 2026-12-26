import { captureElements, clock, day, editTask, setArchived, validDeadline } from "./domain.js";
import { dayProblem } from "./day-plan.js";
import { suggestOn } from "./replan.js";
import { taskTree } from "./subtasks.js";
import { choosePrimary, goalId, goals } from "./goals.js";
import { moveNote } from "./filing.js";
import { validateWorkspace } from "./backup.js";

export function periods(now) {
  const monday = 7 - (now.getDay() + 6) % 7;
  return {
    today: day(now), month: day(now).slice(0, 7),
    past: [day(now, -14), day(now, -1)], ahead: [day(now), day(now, 13)],
    week: [day(now, monday), day(now, monday + 6)], later: day(now, monday + 7),
  };
}
const within = (value, [from, to]) => value >= from && value <= to;
const isMaybe = e => e.group === "Resources" && /^someday\s*\/\s*maybe$/i.test(e.name.trim());

export function sources(state, now) {
  const dates = periods(now), tree = taskTree(state);
  const owners = captureElements(state), active = new Map(owners.map(e => [e.id, e]));
  const blocks = new Map(state.blocks.map(b => [b.taskId, b]));
  const open = state.tasks.filter(t => !t.done && !tree.archived(t) && active.has(t.elementId));
  const upcoming = open.filter(t => !blocks.has(t.id) || within(t.deadline, dates.week) ||
    within(blocks.get(t.id).date, dates.week));
  const calendar = range => state.blocks.filter(b => within(b.date, range) && tree.tasks.has(b.taskId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const notes = (state.notes ?? []).filter(n => active.has(n.elementId));
  const linked = new Set(state.tasks.map(t => t.sourceNoteId));
  const reviewed = new Set();
  for (const review of state.reviews ?? [])
    for (const item of review.items)
      if (item.noteId) reviewed.add(item.noteId + "/" + item.revision);
  const staged = n => isMaybe(active.get(n.elementId));
  const inbox = notes.filter(n => !staged(n) && !linked.has(n.id) && !n.filingRevision &&
    !reviewed.has(n.id + "/" + n.updatedAt)).reverse().sort((a, b) => b.updatedAt - a.updatedAt);
  return {
    tree, dates, active, open, blocks, upcoming, inbox, maybe: notes.filter(staged),
    past: calendar(dates.past), ahead: calendar(dates.ahead), today: calendar([dates.today, dates.today]),
    projects: owners.filter(e => e.group === "Projects"), areas: owners.filter(e => e.group === "Areas"),
    goals: goals(state).filter(g => !g.archived),
  };
}

export function startDraft(kind, now) {
  return { kind, date: day(now), step: 0, picks: [], past: [], ahead: [], notes: [], tasks: [],
    card: 0, idea: 0, promotions: [], archive: "", primary: "" };
}

function requireChoice(value, message = "A selection is no longer available. Start again.") {
  if (!value) throw Error(message);
  return value;
}

function plannable(state, tree, task) {
  return !tree.children.has(task.id) && state.focus?.active?.taskId !== task.id;
}

// Only propose times for selected tasks. Saved reservations remain busy until approval.
export function timeChoices(state, picks, now) {
  const { open, tree, dates, blocks } = sources(state, now);
  const busy = { ...state, blocks: [...state.blocks] };
  return picks.map(pick => {
    const task = requireChoice(open.find(t => t.id === pick.id));
    const block = blocks.get(task.id);
    const reason = !plannable(state, tree, task) ? "Plan subtasks separately or finish Focus first."
      : block?.date === dates.today ? "Already on today’s calendar."
      : task.deadline < dates.today ? "Deadline passed. Edit it in Todo to schedule."
      : "";
    const slot = !reason && !block && !("start" in pick) && suggestOn(busy, { task, block }, dates.today, now);
    const start = "start" in pick ? pick.start : slot ? slot.start : null;
    if (start !== null) busy.blocks.push({ taskId: task.id, date: dates.today, start });
    return { task, block, start, reason };
  });
}

const when = b => b.date + " at " + clock(b.start);
function daily(state, d, src, now, items) {
  requireChoice(d.picks.length <= 3, "Choose up to three tasks.");
  const times = timeChoices(state, d.picks, now);
  const rows = times.filter(r => r.start !== null).map(r => ({
    ...r, slot: { date: d.date, start: r.start },
  }));
  let next = state;
  for (const { task, block, start } of times) {
    const label = src.tree.title(task);
    const row = rows.find(r => r.task === task);
    requireChoice(d.picks.find(p => p.id === task.id).start === start, "Review the proposed times.");
    if (row) {
      requireChoice(!row.reason);
      const error = dayProblem(state, row, rows, now);
      if (error) throw Error(label + " · " + error);
      // Use the normal editor’s family, recurrence and conflict checks. Only
      // take its block change so it cannot trim or rewrite an older task.
      const scheduled = editTask(next, task.id, {
        action: task.action, elementId: task.elementId, duration: task.duration, slot: row.slot,
        ...(!block && { repeat: task.repeat ?? null }),
      });
      next = { ...next, blocks: scheduled.blocks };
    }
    const booking = row?.slot ?? block;
    const change = row ? (block ? "Move from " + when(block) + " to " : "Reserve ") + when(booking)
      : block ? "Keep " + when(block) : "Leave unscheduled";
    items.push({ taskId: task.id, text: label + " · " + change + " · " + task.duration + " min" });
  }
  return next;
}

function weekly(state, d, src, items) {
  let next = state;
  for (const range of ["past", "ahead"]) {
    for (const { id } of d[range]) {
      const b = requireChoice(src[range].find(b => b.taskId === id));
      items.push({ taskId: id, text: (range === "past" ? "Follow up" : "Prepare") +
        " · " + src.tree.title(src.tree.tasks.get(id)) + " · " + when(b) });
    }
  }
  for (const { id, target } of d.notes) {
    const note = requireChoice(src.inbox.find(n => n.id === id));
    const owner = requireChoice(src.active.get(target));
    const keep = note.elementId === target;
    if (!keep) next = moveNote(next, note, owner);
    items.push({ noteId: id, revision: note.updatedAt,
      text: note.title + (keep ? " · Keep in " : " · File in ") + owner.group + " / " + owner.name });
  }
  for (const { id, action, date } of d.tasks) {
    const task = requireChoice(src.upcoming.find(t => t.id === id));
    const block = src.blocks.get(id);
    const due = task.deadline ?? "no deadline";
    let choice = "Keep · " + due;
    if (action === "date" || action === "defer") {
      requireChoice(!task.repeat && state.focus?.active?.taskId !== id, "Edit this occurrence in Todo.");
      requireChoice(validDeadline(date) && (action === "date" ? within(date, src.dates.week) :
        date >= src.dates.later && (!task.deadline || date > task.deadline)), "Check the deadline for " + task.action + ".");
      requireChoice(!block || block.date <= date, "Deadline precedes the block for " + task.action + ". Move it in Calendar first.");
      next = { ...next, tasks: next.tasks.map(t => t.id === id ? { ...t, deadline: date } : t) };
      choice = (action === "date" ? "Deadline" : "Defer deadline") + " · " + due + " → " + date;
    } else requireChoice(action === "keep");
    items.push({ taskId: id, text: src.tree.title(task) + " · " + choice +
      (block ? " · Keep block " + when(block) : " · Leave unscheduled") });
  }
  return next;
}

export function canArchive(state, id) {
  return !state.tasks.some(t => t.elementId === id && !t.done);
}

function monthly(state, d, src, items) {
  let next = state;
  if (d.archive) {
    const project = requireChoice(src.projects.find(e => e.id === d.archive));
    requireChoice(canArchive(state, project.id), "This project still has open tasks.");
    next = setArchived(next, project.id, true);
    items.push({ text: "Archive finished project · " + project.name + " · Keep its notes and history" });
  }
  for (const { id, target } of d.promotions) {
    const note = requireChoice(src.maybe.find(n => n.id === id));
    const project = requireChoice(src.projects.find(e => e.id === target && e.id !== d.archive));
    next = moveNote(next, note, project);
    items.push({ text: "Promote “" + note.title + "” to " + project.name });
  }
  if (d.primary) {
    const goal = requireChoice(src.goals.find(g => goalId(g) === d.primary));
    if (state.goal !== goal) next = choosePrimary(next, d.primary);
    items.push({ text: "Home priority · " + goal.objective });
  }
  return next;
}

// Build a single candidate from the exact records shown. No planner mutations here.
export function preview(state, draft, now) {
  requireChoice(day(now) === draft.date, "The local day changed. Start again with today’s dates.");
  for (const list of [draft.picks, draft.tasks, draft.notes, draft.past, draft.ahead, draft.promotions])
    requireChoice(new Set(list.map(r => r.id)).size === list.length, "Duplicate selection.");
  const src = sources(state, now), items = [];
  let next;
  if (draft.kind === "day") next = daily(state, draft, src, now, items);
  else if (draft.kind === "week") next = weekly(state, draft, src, items);
  else if (draft.kind === "month") next = monthly(state, draft, src, items);
  else throw Error("Unknown review.");
  const record = { kind: draft.kind, date: draft.date, items };
  return validateWorkspace({ ...next, reviews: [...(state.reviews ?? []), record] }, { localReview: true });
}
