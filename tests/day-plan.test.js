import test from "node:test";
import assert from "node:assert/strict";
import { day } from "../src/domain.js";
import { demoPlanner } from "../src/demo.js";
import { approveDay, dayProblem, planDay } from "../src/day-plan.js";
import { undoSlot } from "../src/replan.js";

const now = new Date(2026, 2, 8, 9, 2);
const date = day(now);
const tomorrow = day(now, 1);
const task = (id, priority = "high", deadline = date) =>
  ({ id, action: id, priority, deadline, duration: 30, done: false });
const base = { tasks: [task("b"), task("a")], blocks: [] };
const ids = plan => plan.rows.map(row => row.task.id);

test("deadline, priority, stable ID, cap and replenishment after approval or skip", () => {
  const state = { tasks: [task("z", "high", tomorrow), task("f", "medium"), task("d", "low"),
    task("c"), ...base.tasks], blocks: [] };
  const plan = planDay(state, date, now);
  assert.deepEqual(ids(plan), ["a", "b", "c", "f", "d"]);
  assert.equal(plan.remaining, 1);
  assert.deepEqual(plan.rows.map(r => r.slot.start), [543, 573, 603, 645, 675]);
  const next = approveDay(state, plan.rows[0], plan.rows, now);
  for (const result of [planDay(next, date, now), planDay(state, date, now, new Set(["a"]))]) {
    assert.equal(result.remaining, 0);
    assert.deepEqual(ids(result), ["b", "c", "f", "d", "z"]);
  }
});

test("last half-hour released on skip, deadline inclusive through 20:00 only", () => {
  const late = new Date(date + "T19:29");
  const plan = planDay(base, date, late);
  assert.deepEqual(ids(plan), ["a"]);
  assert.match(plan.excluded[0].reason, /No free/);
  assert.deepEqual(ids(planDay(base, date, late, new Set(["a"]))), ["b"]);
  assert.equal(plan.rows[0].slot.start, 1170);
  plan.rows[0].slot.start++;
  assert.throws(() => approveDay(base, plan.rows[0], plan.rows, late), /20:00/);
  assert.equal(planDay(base, tomorrow, late).rows.length, 0);
  assert.equal(planDay(base, date, new Date(date + "T20:01")).rows.length, 0);
});

test("pinned edits reserve first, provisional and newly occupied times fail closed", () => {
  const slot = { date, start: 550 };
  const edits = new Map([["b", slot]]);
  const { rows } = planDay(base, date, now, new Set(), edits);
  assert.equal(rows[0].slot.start, 580);
  assert.deepEqual(planDay(base, date, now, new Set(["a"]), edits).rows[0].slot, slot);
  rows[0].slot.start--;
  assert.match(dayProblem(base, rows[1], rows, now), /Overlaps/);
  assert.throws(() => approveDay(base, rows[0], rows, now), /Overlaps/);
  const busy = { tasks: [...base.tasks, task("other")], blocks: [{ ...slot, taskId: "other" }] };
  assert.throws(() => approveDay(busy, rows[1], rows, now), /Conflicts/);
  const stale = planDay(busy, date, now, new Set(), edits);
  assert.deepEqual(stale.rows[1].slot, slot);
  assert.match(dayProblem(busy, stale.rows[1], stale.rows, now), /Conflicts/);
});

test("missed block preserves identity and journal, duplicate and unsafe undo refused", () => {
  const block = { taskId: "a", id: "original", start: 480, date };
  const state = { ...base, blocks: [block], focus: { sessions: [{ taskId: "a" }] } };
  const { rows } = planDay(state, date, now);
  const next = approveDay(state, rows[0], rows, now);
  assert.deepEqual(next, { ...state, blocks: [{ ...block, start: 543 }] });
  const receipt = { ...rows[0], applied: next.blocks[0], restoreOriginal: true };
  assert.deepEqual(undoSlot(next, receipt, now), state);
  assert.throws(() => undoSlot(state, receipt, now), /changed/);
  assert.throws(() => undoSlot({ ...next, blocks: [...next.blocks, { ...block, taskId: "b" }] }, receipt, now), /Conflicts/);
  for (const stale of [next, base, { ...state, tasks: [task("a", "low")] },
    { ...state, focus: { active: { taskId: "a" } } }]) {
    assert.throws(() => approveDay(stale, rows[0], rows, now), /changed/);
  }
});

test("valid future, done, focus, invalid and overdue tasks stay out", () => {
  const state = { tasks: [task("future", "high", tomorrow), task("active"), { ...task("done"), done: true },
    task("late", "low", day(now, -1)), { ...task("bad"), duration: 0 }, task("missing", "low", "")],
    blocks: [{ taskId: "future", date: tomorrow, start: 600 }], focus: { active: { taskId: "active" } } };
  const plan = planDay(state, date, now);
  assert.equal(plan.rows.length, 0);
  assert.equal(plan.excluded.length, 5);
});

test("two linked demo approvals at every hour across year rollover", () => {
  for (let hour = 0; hour < 24; hour++) {
    const time = new Date(2026, 11, 31, hour, 59);
    const target = day(time, 3);
    const seed = demoPlanner(time);
    let state = seed;
    for (const id of ["questions", "graph"]) {
      const { rows } = planDay(state, target, time);
      assert.equal(rows[0].task.id, id);
      assert.ok(rows[0].task.sourceNoteId);
      state = approveDay(state, rows[0], rows, time);
    }
    assert.equal(state.blocks.length, seed.blocks.length + 2);
    assert.deepEqual({ ...state, blocks: seed.blocks }, seed);
  }
});

test("malformed duplicate past links are excluded and cannot replace a single selection", () => {
  const block = { taskId: "a", id: "first", date, start: 480 };
  const state = { ...base, blocks: [block] };
  const { rows } = planDay(state, date, now);
  const duplicate = { ...base, blocks: [block, { ...block, id: "second", start: 510 }] };
  const before = structuredClone(duplicate);
  const plan = planDay(duplicate, date, now);
  assert.deepEqual(ids(plan), ["b"]);
  assert.equal(plan.excluded.length, 1);
  assert.equal(plan.excluded[0].task.id, "a");
  assert.match(plan.excluded[0].reason, /Multiple blocks/);
  assert.throws(() => approveDay(duplicate, rows[0], rows, now), /changed/);
  assert.deepEqual(duplicate, before);
});

test("unscheduled undo restores eligibility and refuses repeat or active focus", () => {
  const { rows } = planDay(base, date, now);
  const next = approveDay(base, rows[0], rows, now);
  const receipt = { ...rows[0], applied: next.blocks[0] };
  const restored = undoSlot(next, receipt, now);
  assert.deepEqual(ids(planDay(restored, date, now)), ["a", "b"]);
  assert.throws(() => undoSlot(restored, receipt, now), /changed/);
  assert.throws(() => undoSlot({ ...next, focus: { active: { taskId: "a" } } }, receipt, now), /changed/);
});

test("late future block moves once, restores exactly, and never displaces another booking", () => {
  const block = { id: "late", taskId: "a", date: tomorrow, start: 600 };
  const state = { ...base, blocks: [block] };
  const { rows } = planDay(state, date, now);
  assert.equal(rows[0].issue, "After deadline");
  const next = approveDay(state, rows[0], rows, now);
  assert.deepEqual(next.blocks, [{ ...block, date, start: 543 }]);
  const receipt = { ...rows[0], applied: next.blocks[0], restoreOriginal: true };
  const busy = { ...next, blocks: [...next.blocks, { ...block, id: "other", taskId: "b" }] };
  const before = structuredClone(busy);
  assert.throws(() => undoSlot(busy, receipt, now), /Conflicts/);
  assert.deepEqual(busy, before);
  assert.deepEqual(undoSlot(next, receipt, now), state);
});

test("future conflict must still exist on approval and must be resolved before undo", () => {
  const original = { id: "one", taskId: "a", date, start: 660 };
  const other = { id: "two", taskId: "b", date, start: 670 };
  const state = { ...base, blocks: [original, other] };
  const { rows } = planDay(state, date, now);
  assert.equal(rows[0].issue, "Conflict");
  const free = { ...state, blocks: [original] };
  assert.throws(() => approveDay(free, rows[0], rows, now), /changed/);
  const next = approveDay(state, rows[0], rows, now);
  assert.deepEqual(next.blocks, [{ ...original, start: 543 }, other]);
  assert.deepEqual(ids(planDay(next, date, now)), []);
  const receipt = { ...rows[0], applied: next.blocks[0], restoreOriginal: true };
  assert.throws(() => undoSlot(next, receipt, now), /Conflicts/);
  assert.deepEqual(undoSlot({ ...next, blocks: [next.blocks[0]] }, receipt, now), free);
});
