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
export function validate(state, p, id) {
  if (
    !p.action.trim() ||
    !captureElements(state).some((e) => e.id === p.elementId) ||
    !durationOK(p.duration)
  )
    throw Error("Enter an action, a category and 5–180 whole minutes.");
  if (
    !p.slot ||
    !/^\d{4}-\d\d-\d\d$/.test(p.slot.date) ||
    !fits(schedule(state, p.slot.date), p.slot.start, p.duration)
  )
    throw Error("Choose a free time between 08:00 and 20:00.");
  if (state.tasks.some((t) => t.id === id)) throw Error("Task already exists.");
  const task = {
    id,
    action: p.action.trim(),
    elementId: p.elementId,
    duration: p.duration,
    done: false,
  };
  return {
    ...state,
    tasks: [...state.tasks, task],
    blocks: [
      ...state.blocks,
      { taskId: id, date: p.slot.date, start: p.slot.start },
    ],
  };
}
export function move(state, id, start) {
  const block = state.blocks.find((b) => b.taskId === id);
  const task = state.tasks.find((t) => t.id === id);
  if (!fits(schedule(state, block.date, id), start, task.duration))
    throw Error("Choose a free time between 08:00 and 20:00.");
  return {
    ...state,
    blocks: state.blocks.map((b) => (b === block ? { ...b, start } : b)),
  };
}
export function toggle(state, id) {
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

export function captureElements(state) {
  // Keep the original Past work classification available on legacy planners.
  return catalog(state).filter((e) =>
    !e.archived && (e.group !== "Archives" || e.id === "past"));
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
  const pending = new Map(state.tasks.filter((t) => !t.done).map((t) => [t.id, t]));
  const first = state.blocks
    .filter((b) => pending.has(b.taskId) &&
      (b.date > today || (b.date === today && b.start + pending.get(b.taskId).duration > minute)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start ||
      (a.taskId < b.taskId ? -1 : a.taskId > b.taskId ? 1 : 0))[0];
  const next = first ? {
    ...first,
    task: pending.get(first.taskId),
    today: first.date === today,
    ongoing: first.date === today && first.start <= minute,
  } : null;
  return { zones, next };
}

export function goalElements(state) {
  return captureElements(state).filter((e) => e.group !== "Archives");
}

export function confirmGoal(state, objective, proposal, id, now = new Date()) {
  if (state.onboarding === "confirmed") throw Error("Goal already confirmed.");
  if (!objective.trim()) throw Error("Enter your 12-week goal.");
  if (!goalElements(state).some((e) => e.id === proposal.elementId))
    throw Error("Choose an active PARA element.");
  const scheduled = validate(state, proposal, id);
  const { date, start } = proposal.slot;
  if (day(new Date(date + "T12:00")) !== date || date < day(now) ||
      (date === day(now) && start <= now.getHours() * 60 + now.getMinutes()))
    throw Error("Choose a future date and time.");
  return {
    ...scheduled,
    onboarding: "confirmed",
    goal: { objective: objective.trim(), endDate: day(now, 84), firstTaskId: id },
  };
}
