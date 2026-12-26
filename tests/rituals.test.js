import test from "node:test";
import assert from "node:assert/strict";
import { day } from "../src/domain.js";
import { demoPlanner } from "../src/demo.js";
import { legacyDemo } from "./fixtures/legacy-demo.js";
import { exportFile, importFile, validateWorkspace } from "../src/backup.js";
import { replaceCurrent } from "../src/storage.js";
import { periods, preview, sources, startDraft, timeChoices } from "../src/rituals.js";

const now = new Date("2028-03-12T09:00");
const seed = demoPlanner(now);
const draft = kind => startDraft(kind, now);
const item = (list, id) => list.find(t => t.id === id);
const data = next => importFile(exportFile(JSON.stringify(next), "demo")).data;

test("local Sunday, Monday, leap day, month, year and both DST shifts", () => {
  for (const [date, monday] of [["2028-03-12", "2028-03-13"], ["2028-11-05", "2028-11-06"],
    ["2028-02-29", "2028-03-06"], ["2028-01-31", "2028-02-07"], ["2028-12-31", "2029-01-01"]]) {
    const t = new Date(date + "T23:59");
    const p = periods(t);
    assert.deepEqual(p.week, [monday, day(new Date(monday + "T12:00"), 6)]);
    assert.equal(p.month, date.slice(0, 7));
    assert.deepEqual(p.past, [day(t, -14), day(t, -1)]);
    assert.deepEqual(p.ahead, [date, day(t, 13)]);
    assert.throws(() => preview(seed, startDraft("week", t), new Date(day(t, 1) + "T00:01")), /day changed/);
  }
});

test("calendar windows include both edges, without leaking outside, and keep historical work", () => {
  const state = structuredClone(seed);
  state.blocks = [-15, -14, -1, 0, 13, 14].map((n, i) => ({ taskId: state.tasks[i].id, start: 600, date: day(now, n) }));
  const src = sources(state, now);
  assert.deepEqual(src.past, state.blocks.slice(1, 3));
  assert.deepEqual(src.ahead, state.blocks.slice(3, 5));
  assert.deepEqual(src.today, state.blocks.slice(3, 4));
});

test("a chosen day uses real openings, keeps links and never silently reserves unchosen work", () => {
  const d = draft("day");
  d.picks = ["questions", "graph", "total"].map(id => ({ id }));
  d.picks = timeChoices(seed, d.picks, now).map(({ task, start }) => ({ id: task.id, start }));
  assert.ok(d.picks.every(p => p.start > 540));
  const next = preview(seed, d, now);
  assert.equal(next.blocks.length, seed.blocks.length + 3);
  assert.equal(next.reviews[0].items.length, 3);
  assert.deepEqual({ ...next, blocks: seed.blocks, reviews: undefined }, { ...seed, reviews: undefined });
  assert.deepEqual(data(next), next);
  d.picks.push({ id: "save", start: null });
  assert.throws(() => preview(seed, d, now), /three/);
});

test("simultaneous proposals, stale times and hidden reservations abort the whole day", () => {
  const d = draft("day"), bytes = JSON.stringify(seed);
  d.picks = [{ id: "graph", start: 660 }, { id: "questions", start: 665 }];
  assert.throws(() => preview(seed, d, now), /Overlaps/);
  d.picks[1].start = 600;
  assert.throws(() => preview(seed, d, now), /Conflicts/);
  d.picks[1].start = 540;
  assert.throws(() => preview(seed, d, now), /passed/);
  d.picks[1].start = 1200;
  assert.throws(() => preview(seed, d, now), /08:00/);
  assert.equal(JSON.stringify(seed), bytes);
});

test("weekly choices stay scoped, keep reminders, file deliberately and exclude archived records", () => {
  const d = draft("week");
  const src = sources(seed, now);
  assert.deepEqual(src.inbox.map(n => n.id), ["capture", "cards-note"]);
  assert.deepEqual(src.maybe.map(n => n.id), ["tutor"]);
  assert.ok(!item(src.upcoming, "paper"));
  d.notes = [{ id: "capture", target: "stats" }, { id: "cards-note", target: "practice" }];
  d.tasks = [{ id: "questions", action: "defer", date: src.dates.later },
    { id: "graph", action: "date", date: src.dates.week[0] }, { id: "jog", action: "keep" }];
  d.past = [{ id: "tour" }];
  d.ahead = [{ id: "tree" }];
  const next = preview(seed, d, now);
  assert.deepEqual(next.blocks, seed.blocks);
  assert.deepEqual(next.reminders, seed.reminders);
  assert.equal(next.reviews[0].items.length, 7);
  assert.equal(item(next.tasks, "questions").deadline, src.dates.later);
  assert.equal(item(next.notes, "capture").elementId, "stats");
  assert.deepEqual(sources(next, now).inbox, []);
  assert.deepEqual(data(next), next);
  const changed = structuredClone(next);
  item(changed.notes, "cards-note").updatedAt++;
  assert.equal(sources(changed, now).inbox[0].id, "cards-note");
  d.tasks.push({ id: "paper", action: "keep" });
  assert.throws(() => preview(seed, d, now), /selection/);
});

test("late batch failure cannot file an earlier card, overwrite a repeat or create a deadline conflict", () => {
  const d = draft("week"), before = JSON.stringify(seed);
  d.notes = [{ id: "capture", target: "stats" }, { id: "cards-note", target: "survey" }];
  assert.throws(() => preview(seed, d, now), /selection/);
  d.notes.pop();
  d.tasks = [{ id: "tree", action: "date", date: day(now, 1) }];
  assert.throws(() => preview(seed, d, now), /precedes/);
  const repeat = structuredClone(seed);
  item(repeat.tasks, "tree").repeat = { frequency: "daily", weekdays: [], until: "", calendar: true };
  assert.throws(() => preview(repeat, d, now), /Todo/);
  assert.equal(JSON.stringify(seed), before);
});

test("monthly archive, promotion and whole primary swap keep active and archived history", () => {
  const d = draft("month");
  d.archive = "stats";
  assert.throws(() => preview(seed, d, now), /open tasks/);
  d.archive = "orientation";
  d.promotions = [{ id: "tutor", target: "orientation" }];
  assert.throws(() => preview(seed, d, now), /selection/);
  d.promotions[0].target = "stats";
  d.primary = "micro";
  const next = preview(seed, d, now);
  assert.equal(next.goal.id, "micro");
  assert.deepEqual(next.cycle.otherGoals[0], seed.goal);
  assert.ok(item(next.elements, "orientation").archived && item(next.elements, "survey").archived);
  assert.equal(item(next.notes, "tutor").elementId, "stats");
  for (const field of ["focus", "tasks", "blocks", "reminders", "tags"]) assert.deepEqual(next[field], seed[field]);
  assert.deepEqual(data(next), next);
});

test("empty, legacy and archived-only workspaces save a dated receipt without synthetic content", () => {
  for (const state of [{ elements: [], tasks: [], blocks: [] }, legacyDemo(now),
    { elements: [{ id: "old", group: "Archives", name: "Old" }], tasks: [], blocks: [] }]) {
    for (const kind of ["day", "week", "month"]) {
      const next = preview(state, draft(kind), now);
      assert.deepEqual(data(next), { ...state, reviews: [{ kind, date: day(now), items: [] }] });
    }
  }
});

test("review backups reject foreign fields and malformed local dates or references", () => {
  const next = preview(seed, draft("week"), now);
  for (const patch of [{ date: "2027-02-29" }, { kind: "journal" }, { extra: 1 }, { items: null },
    { items: [{ text: 42 }] }, { items: [{ text: "bad", taskId: "<>" }] },
    { items: [{ text: "bad", noteId: "capture" }] }])
    assert.throws(() => validateWorkspace({ ...next, reviews: [{ ...next.reviews[0], ...patch }] }), /review/);
});

test("verified save and exact undo reject stale bytes, failed writes and subsequent edits", () => {
  const raw = JSON.stringify(seed), after = JSON.stringify(preview(seed, draft("day"), now));
  let saved = raw, count = 0;
  const store = { getItem: () => saved, setItem: (k, v) => { saved = v; count++; } };
  replaceCurrent(raw, after, store);
  assert.equal(count, 1);
  assert.throws(() => replaceCurrent(raw, after, store), /changed/);
  replaceCurrent(after, raw, store);
  assert.equal(saved, raw);
  store.setItem = () => {};
  assert.throws(() => replaceCurrent(raw, after, store), /verify/);
  assert.equal(saved, raw);
});

test("legacy undated local goals and task wording survive scheduling without a migration", () => {
  const state = { goal: { objective: "An older goal" }, elements: [{ id: "p", name: "Study", group: "Projects" }],
    tasks: [{ id: "t", action: "  Keep these spaces  ", elementId: "p", duration: 10, done: false }], blocks: [] };
  const d = draft("day");
  d.picks = [{ id: "t", start: 660 }];
  const next = preview(state, d, now);
  assert.equal(next.blocks[0].start, 660);
  assert.deepEqual(next.tasks, state.tasks);
  assert.deepEqual(next.goal, state.goal);
  assert.ok(!("cycle" in next) && !("focus" in next));
  assert.throws(() => exportFile(JSON.stringify(next), "personal"), /goal/);
});

test("a future booking stays put unless explicitly moved and never consumes a suggested opening", () => {
  const d = draft("day");
  d.picks = [{ id: "jog" }, { id: "questions" }];
  const [booked, free] = timeChoices(seed, d.picks, now);
  assert.equal(booked.start, null);
  assert.equal(free.start, 541);
  d.picks[0].start = null;
  d.picks[1].start = 541;
  assert.deepEqual(preview(seed, d, now).blocks.slice(0, -1), seed.blocks);
  d.picks[0].start = 720;
  const next = preview(seed, d, now);
  assert.deepEqual(next.blocks.filter(b => b.taskId === "jog"), [{ taskId: "jog", date: day(now), start: 720 }]);
  assert.deepEqual(next.reminders, seed.reminders);
});
