import test from "node:test";
import assert from "node:assert/strict";
import { candidates, confirmSlot, problem, suggest, undoSlot } from "../src/replan.js";

const now = new Date("2026-07-01T09:02");
const date = "2026-07-01";
const task = { id: "a", action: "Proofread", deadline: date, duration: 30,
  priority: "high", elementId: "study", sourceNoteId: "note", sourceRevision: 3, done: false };
const other = { id: "b", action: "Lecture", duration: 60 };
const state = { tasks: [task, other], blocks: [{ taskId: "b", date, start: 540 }],
  goal: { firstTaskId: "a" }, focus: { sessions: [{ taskId: "a" }] }, legacy: true };
const [choice] = candidates(state, now);
const slot = { date, start: 600 };

test("only pending tasks with deadlines, priority order and minute precision", () => {
  const low = { ...task, id: "c", priority: "low" };
  const s = { tasks: [other, low, task, { ...task, id: "d", done: true }], blocks: [] };
  const options = candidates(s, now);
  assert.deepEqual(options.map(c => c.task.id), ["a", "c"]);
  assert.equal(suggest(s, options[0], now).start, 543);
  assert.equal(suggest(s, options[1], now).start, 555);
  assert.deepEqual(suggest(state, choice, now), slot);
  assert.equal(suggest(state, { task: other }, now), undefined);
  assert.equal(suggest(state, { task: { ...task, done: true } }, now), undefined);
});

test("no slot by deadline, expired deadline, next day and manual limits", () => {
  const late = new Date(date + "T19:30");
  assert.equal(suggest(state, choice, late), undefined);
  const tomorrow = "2026-07-02";
  assert.equal(suggest(state, choice, new Date(tomorrow)), undefined);
  const later = { ...task, deadline: tomorrow };
  assert.deepEqual(suggest(state, { task: later }, late), { date: tomorrow, start: 480 });
  assert.match(problem(state, choice, { ...slot, date: tomorrow }, now), /deadline/);
  assert.match(problem(state, choice, { date, start: 1171 }, now), /20:00/);
  assert.throws(() => confirmSlot(state, choice, slot, new Date(date + "T10:00")), /passed/);
});

test("confirmation preserves everything except schedule and rejects replays and stale choices", () => {
  const next = confirmSlot(state, choice, slot, now);
  assert.deepEqual(next, { ...state, blocks: [...state.blocks, { ...slot, taskId: "a" }] });
  for (const stale of [next, { ...state, tasks: [other] },
    { ...state, focus: { active: { taskId: "a" } } },
    ...[{ done: true }, { priority: "low" }, { deadline: "" }, { duration: 20 }]
      .map(patch => ({ ...state, tasks: [{ ...task, ...patch }, other] }))]) {
    assert.throws(() => confirmSlot(stale, choice, slot, now), /changed/);
  }
  const busy = { ...state, blocks: [{ taskId: "b", date, start: 629 }] };
  assert.throws(() => confirmSlot(busy, choice, slot, now), /Lecture/);
  const receipt = { ...choice, applied: next.blocks.at(-1) };
  assert.deepEqual(undoSlot(next, receipt, now), state);
  assert.throws(() => undoSlot(state, receipt, now), /changed/);
});

test("undo rechecks original opening, task and applied block", () => {
  const block = { taskId: "a", date, start: 690, legacy: "keep" };
  const original = { ...state, blocks: [...state.blocks, block] };
  const selected = { task, block };
  const next = confirmSlot(original, selected, slot, now);
  const receipt = { ...selected, applied: next.blocks.at(-1) };
  assert.equal(receipt.applied.legacy, "keep");
  assert.deepEqual(undoSlot(next, receipt, now), original);
  assert.throws(() => undoSlot(next, receipt, new Date(date + "T12:00")), /passed/);
  assert.throws(() => undoSlot({ ...next, tasks: [other] }, receipt, now), /changed/);
  assert.throws(() => undoSlot({ ...next, blocks: [{ ...block, taskId: "b" }, receipt.applied] },
    receipt, now), /Lecture/);
  for (const bad of [{ ...block, date: "2026-06-30" }, { ...block, date: "2026-07-02" }]) {
    assert.throws(() => undoSlot(next, { ...receipt, block: bad }, now));
  }
});
