import { checkFamilies, taskTree } from "./subtasks.js";
export const elements = [
  { id: "studio", group: "Projects", name: "Personal project" },
  { id: "study", group: "Areas", name: "Classes" },
  { id: "club", group: "Areas", name: "Activities" },
  { id: "library", group: "Resources", name: "Reading list" },
  { id: "past", group: "Archives", name: "Past work" },
];

export function day(date = new Date(), offset = 0) {
  const d = new Date(date);
  d.setDate(d.getDate() + offset);
  return [String(d.getFullYear()).padStart(4, "0"), d.getMonth() + 1, d.getDate()].map(pad).join("-");
}
const pad = (n) => String(n).padStart(2, "0");
export const clock = (n) => pad(Math.floor(n / 60)) + ":" + pad(n % 60);
export function minutes(time) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}
export const durationOK = (n) => Number.isInteger(n) && n >= 5 && n <= 180;
export function schedule(state, date, except) {
  return state.blocks
    .filter((b) => b.date === date && b.taskId !== except)
    .map((b) => ({ ...b, task: state.tasks.find((t) => t.id === b.taskId) }))
    .filter(b => b.task) // A legacy session can outlive its task and leave an orphan block.
    .sort((a, b) => a.start - b.start ||
      (a.taskId < b.taskId ? -1 : a.taskId > b.taskId ? 1 : 0));
}

// Parse at local noon so a UTC date boundary or DST shift cannot move the day.
export function weekOf(state, date) {
  const selected = new Date(date + "T12:00");
  const monday = -((selected.getDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, index) => {
    const date = day(selected, monday + index);
    return { date, blocks: schedule(state, date) };
  });
}
export function fits(blocks, start, length) {
  return (
    Number.isInteger(start) &&
    start >= 480 &&
    start + length <= 1200 &&
    blocks.every(
      (b) => start + length <= b.start || start >= b.start + b.task.duration,
    )
  );
}
export const priorities = ["low", "medium", "high"];

export function validDeadline(date) {
  return typeof date === "string" && /^(?!0000)\d{4}-\d\d-\d\d$/.test(date) &&
    day(new Date(date + "T12:00")) === date;
}

// Omitted fields survive partial edits. An empty control explicitly clears a value.
function planning(task, p) {
  for (const key of ["priority", "deadline"]) {
    if (!Object.hasOwn(p, key)) continue;
    if (p[key] === "") delete task[key];
    else task[key] = p[key];
  }
  if (Object.hasOwn(p, "repeat")) {
    if (p.slot) delete task.planWarning;
    if (p.repeat === null) {
      if (task.repeat) task.stopped = true;
      delete task.repeat;
    } else {
      task.deadline ||= p.slot?.date;
      nextDate(task.deadline, p.repeat);
      task.repeat = p.repeat;
      delete task.stopped;
    }
  }
  return task;
}

function checkTask(state, p, existing, allowUnscheduled = false) {
  if (Object.hasOwn(p, "deadline") && p.deadline !== "" && !validDeadline(p.deadline))
    throw Error("Choose a valid deadline.");
  if (Object.hasOwn(p, "priority") && p.priority !== "" && !priorities.includes(p.priority))
    throw Error("Choose a valid priority.");
  const retained = existing && p.elementId === existing.elementId;
  if (
    !p.action.trim() ||
    (!retained && !captureElements(state).some(e => e.id === p.elementId)) ||
    !durationOK(p.duration)
  )
    throw Error("Enter an action, a category and 5–180 whole minutes.");
  if (p.repeat && p.deadline && p.slot?.date > p.deadline)
    throw Error("Schedule recurring tasks on or before their deadline.");
  if (allowUnscheduled && p.slot === null) return;
  if (existing && p.slot === null && Object.hasOwn(p, "repeat") &&
      !state.blocks.some(b => b.taskId === existing.id)) return;
  if (
    !p.slot ||
    !/^\d{4}-\d\d-\d\d$/.test(p.slot.date) ||
    day(new Date(p.slot.date + "T12:00")) !== p.slot.date ||
    !fits(schedule(state, p.slot.date, existing?.id), p.slot.start, p.duration)
  )
    throw Error("Choose a free time between 08:00 and 20:00.");
}

export function editTask(state, id, p) {
  const task = state.tasks.find(t => t.id === id);
  const block = state.blocks.find(b => b.taskId === id);
  if (!task || (task.done && task.repeat) || (!block && !Object.hasOwn(p, "repeat")))
    throw Error("This task is no longer available.");
  if (state.blocks.filter(b => b.taskId === id).length > 1)
    throw Error("Multiple Calendar blocks linked. Review the links before editing.");
  const tree = checkFamilies(state);
  if ("parentId" in p && task.parentId !== p.parentId)
    throw Error("The parent link changed. Reopen this task.");
  if (tree.locked(task) || (task.parentId && (p.repeat || "tagIds" in p || p.elementId !== task.elementId)))
    throw Error("Check the parent. Subtasks inherit PARA and cannot repeat.");
  if (tree.children.has(id) && !block && p.slot)
    throw Error("Schedule the subtasks individually.");
  checkTask(state, p, task);
  const { action, duration, elementId, slot } = p;
  return {
    ...state,
    tasks: state.tasks.map(t => t === task ? planning({ ...t, action: action.trim(), duration, elementId }, p)
      : t.parentId === id && elementId !== task.elementId ? { ...t, elementId } : t),
    blocks: !block && slot ? [...state.blocks, { taskId: id, date: slot.date, start: slot.start }]
      : state.blocks.map(b => b === block ? { ...b, date: slot.date, start: slot.start } : b),
  };
}

export function validate(state, p, id, { allowUnscheduled = false } = {}) {
  const child = Object.hasOwn(p, "parentId");
  if (child) {
    const parent = checkFamilies(state).tasks.get(p.parentId);
    if (!parent || !parent.id || parent.parentId || parent.done || parent.familyArchived ||
        parent.elementId !== p.elementId || p.repeat || "tagIds" in p ||
        state.focus?.active?.taskId === parent.id || state.blocks.some(b => b.taskId === id))
      throw Error("Choose an open parent outside Focus. Subtasks inherit PARA and cannot repeat.");
  }
  checkTask(state, p, undefined, child || allowUnscheduled);
  if (state.tasks.some((t) => t.id === id)) throw Error("Task already exists.");
  const task = {
    id,
    ...(child && { parentId: p.parentId }),
    action: p.action.trim(),
    elementId: p.elementId,
    duration: p.duration,
    done: false,
  };
  return {
    ...state,
    tasks: [...state.tasks, planning(task, p)],
    blocks: p.slot ? [...state.blocks, { taskId: id, date: p.slot.date, start: p.slot.start }] : state.blocks,
  };
}
export function move(state, id, start) {
  const block = state.blocks.find((b) => b.taskId === id);
  const task = state.tasks.find((t) => t.id === id);
  if (!task || !block || checkFamilies(state).locked(task))
    throw Error("This task is no longer available.");
  if (!fits(schedule(state, block.date, id), start, task.duration))
    throw Error("Choose a free time between 08:00 and 20:00.");
  return {
    ...state,
    blocks: state.blocks.map((b) => (b === block ? { ...b, start } : b)),
  };
}
// Civil dates only. Advance at most one week, even when years overdue.
export function nextDate(anchor, rule) {
  const { frequency, weekdays, until, calendar } = rule;
  if (!validDeadline(anchor) || !["daily", "weekly"].includes(frequency) ||
      typeof calendar !== "boolean" || (until !== "" && (!validDeadline(until) || until < anchor)) ||
      !Array.isArray(weekdays) || (frequency === "weekly" && !weekdays.length) ||
      weekdays.some(n => !Number.isInteger(n) || n < 0 || n > 6))
    throw Error("Check the deadline, end date and weekly days.");
  const date = new Date(anchor + "T12:00");
  do {
    date.setDate(date.getDate() + 1);
  } while (frequency === "weekly" && !weekdays.includes(date.getDay()));
  const next = day(date);
  return validDeadline(next) && (!until || next <= until) ? next : null;
}

function advance(state, task, now) {
  const deadline = nextDate(task.deadline, task.repeat);
  if (!durationOK(task.duration) || state.tasks.some(t => t.previousId === task.id) ||
      state.tasks.filter(t => t.id === task.id).length !== 1)
    throw Error("Check this series before completing it.");
  const tasks = state.tasks.map(t => t === task ? { ...task, done: true } : t);
  if (!deadline) return { ...state, tasks };

  const id = crypto.randomUUID();
  const next = { ...task, id, deadline, previousId: task.id, seriesId: task.seriesId ?? task.id };
  let blocks = state.blocks;
  if (task.repeat.calendar) {
    const linked = blocks.filter(b => b.taskId === task.id);
    const start = linked[0]?.start;
    const busy = schedule(state, deadline);
    if (linked.length !== 1 || !validDeadline(linked[0].date))
      next.planWarning = "Need one linked block";
    else if (deadline < day(now) || (deadline === day(now) && start <= now.getHours()*60 + now.getMinutes()))
      next.planWarning = "Time already passed";
    else if (busy.length !== blocks.filter(b => b.date === deadline).length ||
             busy.some(b => !durationOK(b.task.duration) || !Number.isInteger(b.start)) ||
             !fits(busy, start, task.duration))
      next.planWarning = "Calendar conflict";
    else blocks = [...blocks, { taskId: id, date: deadline, start }];
  }
  tasks.push(next);
  return { ...state, tasks, blocks };
}

export function toggle(state, id, now = new Date()) {
  const task = state.tasks.find(t => t.id === id);
  const tree = checkFamilies(state);
  if (!task || tree.archived(task) || (task.parentId && tree.root(task).done))
    throw Error("Restore or reopen the parent first.");
  if (tree.children.get(id)?.some(child => !child.done))
    throw Error("Finish all subtasks first, then complete the parent.");
  if ((task.parentId || tree.children.has(id)) && state.focus?.active?.taskId === id)
    throw Error("Finish the active Focus session first.");
  if (task?.repeat) {
    if (task.done) return state;
    if (state.focus?.active?.taskId === id) throw Error("Finish the active Focus session first.");
    return advance(state, task, now);
  }
  return {
    ...state,
    tasks: state.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
  };
}
export function progress(state, id) {
  const linked = state.tasks.filter((t) => t.elementId === id);
  return [linked.filter((t) => t.done).length, linked.length];
}

const groups = ["Projects", "Areas", "Resources", "Archives"];

function catalog(state) {
  return (state.elements ?? elements).filter((e) =>
    e?.id && (e.archived || groups.includes(e.group)));
}

export const activeGroups = groups.slice(0, 3);

export function captureElements(state) {
  return catalog(state).filter((e) => !e.archived && activeGroups.includes(e.group));
}

function details(name, group) {
  if (typeof name !== "string" || !name.trim() || name.trim().length > 80)
    throw Error("Enter a name between 1 and 80 characters.");
  if (!activeGroups.includes(group)) throw Error("Choose an active group.");
  return { name: name.trim(), group };
}

function matches(state, id) {
  if (typeof id !== "string" || !id.trim() || id !== id.trim())
    throw Error("Invalid element ID.");
  return state.elements.filter((e) => e?.id === id);
}

export function createElement(state, id, name, group) {
  if (matches(state, id).length) throw Error("Element already exists.");
  return { ...state, elements: [...state.elements, { id, ...details(name, group) }] };
}

function changeElement(state, id, archived, patch) {
  const found = matches(state, id);
  const element = found[0];
  if (found.length !== 1 || !activeGroups.includes(element.group) ||
      Boolean(element.archived) !== archived)
    throw Error("Element unavailable. Close the editor and choose again.");
  return { ...state, elements: state.elements.map((e) =>
    e === element ? { ...e, ...patch } : e) };
}

export function updateElement(state, id, name, group) {
  return changeElement(state, id, false, details(name, group));
}

export function setArchived(state, id, archived) {
  if (typeof archived !== "boolean") throw Error("Invalid archive status.");
  return changeElement(state, id, !archived, { archived });
}

export function zoneElements(state, group) {
  return catalog(state).filter((e) => (e.archived ? "Archives" : e.group) === group);
}

export function snapshot(state, now = new Date()) {
  const zones = groups.map((group) => ({
    group,
    count: zoneElements(state, group).length,
  }));

  const today = day(now);
  const minute = now.getHours() * 60 + now.getMinutes();
  const tree = taskTree(state);
  const pending = new Map(state.tasks.filter((t) => !t.done && !tree.archived(t)).map((t) => [t.id, t]));
  const upcoming = state.blocks
    .filter((b) => pending.has(b.taskId) &&
      (b.date > today || (b.date === today && b.start + pending.get(b.taskId).duration > minute)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start ||
      (a.taskId < b.taskId ? -1 : a.taskId > b.taskId ? 1 : 0));
  const describe = block => block ? {
    ...block,
    task: pending.get(block.taskId),
    today: block.date === today,
    ongoing: block.date === today && block.start <= minute,
  } : null;
  return { zones, next: describe(upcoming[0]), following: describe(upcoming[1]) };
}

export function goalElements(state) {
  return captureElements(state);
}

export function confirmGoal(state, objective, proposal, id, now = new Date()) {
  if (state.onboarding === "confirmed" || state.goal) throw Error("Goal already confirmed.");
  if (!objective.trim()) throw Error("Enter your 12-week goal.");
  if (!goalElements(state).some((e) => e.id === proposal.elementId))
    throw Error("Choose an active PARA element.");
  const scheduled = validate(state, proposal, id);
  const { date, start } = proposal.slot;
  if (date > day(now, 84)) throw Error("Choose a first action within the 12-week cycle.");
  if (day(new Date(date + "T12:00")) !== date || date < day(now) ||
      (date === day(now) && start <= now.getHours() * 60 + now.getMinutes()))
    throw Error("Choose a future date and time.");
  return {
    ...scheduled,
    onboarding: "confirmed",
    goal: { objective: objective.trim(), endDate: day(now, 84), firstTaskId: id },
  };
}

const outcomes = ["completed", "deferred", "abandoned"];

export function elapsedSeconds(session, now = new Date()) {
  return Math.max(0, Math.floor((now - Date.parse(session.startedAt)) / 1000));
}

export function normalizeFocus(focus) {
  const iso = value => typeof value === "string" &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
  const valid = s => typeof s?.id === "string" && s.id.length > 0 &&
    typeof s.taskId === "string" && s.taskId.length > 0 &&
    iso(s.startedAt) && durationOK(s.plannedMinutes);
  const ids = new Set();
  const finished = s => {
    if (!valid(s) || ids.has(s.id) || !iso(s.endedAt) || !outcomes.includes(s.outcome) ||
        s.actualSeconds !== elapsedSeconds(s, Date.parse(s.endedAt))) return false;
    ids.add(s.id);
    return true;
  };
  const sessions = Array.isArray(focus?.sessions) ? focus.sessions.filter(finished) : [];
  const active = focus?.active;
  if (valid(active) && !ids.has(active.id) &&
      !("endedAt" in active || "outcome" in active || "actualSeconds" in active))
    return { active, sessions };
  return { active: null, sessions };
}

function focusTotals() {
  return { counts: { completed: 0, deferred: 0, abandoned: 0 }, totalSeconds: 0 };
}

function addSession(totals, session) {
  totals.counts[session.outcome]++;
  totals.totalSeconds += session.actualSeconds;
}

export function weeklyFocusReview(state, now) {
  // Use the calendar's local dates independently of scheduled blocks.
  const days = weekOf({ blocks: [] }, day(now)).map(({ date }) => ({ date, ...focusTotals() }));
  const byDate = new Map(days.map(entry => [entry.date, entry]));
  const totals = focusTotals();
  for (const session of normalizeFocus(state?.focus).sessions) {
    const entry = byDate.get(day(new Date(session.endedAt)));
    if (!entry) continue;
    addSession(entry, session);
    addSession(totals, session);
  }
  return { days, ...totals };
}

export function dailyFocusReview(state, now) {
  const today = day(now);
  const tasks = Array.isArray(state?.tasks) ? state.tasks.filter(Boolean) : [];
  const tree = taskTree({ tasks });
  const titles = new Map(tasks.map(task => [task.id, tree.title(task)]));
  const totals = focusTotals();
  const rows = [];
  for (const { id, taskId, outcome, endedAt, actualSeconds } of normalizeFocus(state?.focus).sessions) {
    const end = new Date(endedAt);
    if (day(end) !== today) continue;
    const title = titles.get(taskId);
    addSession(totals, { outcome, actualSeconds });
    rows.push({ id, outcome, actualSeconds, endedAt,
      time: clock(end.getHours() * 60 + end.getMinutes()),
      title: typeof title === "string" && title.trim() ? title : "Task unavailable" });
  }
  rows.sort((a, b) => Date.parse(b.endedAt) - Date.parse(a.endedAt) || (a.id < b.id ? -1 : 1));
  return { rows, ...totals };
}

export function focusDuration(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const rest = seconds % 60;
  const parts = [];
  if (hours) parts.push(hours + "h");
  if (hours || minutes) parts.push((hours ? pad(minutes) : minutes) + "m");
  if (rest || !seconds) parts.push(rest + "s");
  return parts.join(" ");
}

export function startFocus(state, taskId, now = new Date(), id = crypto.randomUUID()) {
  const { active, sessions } = state.focus;
  if (active || sessions.some(s => s.id === id)) throw Error("Focus already started.");
  const task = state.tasks.find(t => t.id === taskId);
  if (!task || task.done || !durationOK(task.duration) || checkFamilies(state).archived(task))
    throw Error("Choose a pending task to start focus.");
  const session = { id, taskId, startedAt: now.toISOString(), plannedMinutes: task.duration };
  return { ...state, focus: { active: session, sessions } };
}

export function finishFocus(state, id, outcome, now = new Date()) {
  const { active, sessions } = state.focus;
  if (!active || active.id !== id) throw Error("This session is no longer active.");
  if (!outcomes.includes(outcome)) throw Error("Choose a focus outcome.");
  const entry = { ...active, endedAt: now.toISOString(),
    actualSeconds: elapsedSeconds(active, now), outcome };
  const task = state.tasks.find(t => t.id === active.taskId);
  const focus = { active: null, sessions: [...sessions, entry] };
  const recorded = { ...state, focus };
  return outcome === "completed" && task && !task.done ? toggle(recorded, task.id, now) : recorded;
}
