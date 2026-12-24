import test from "node:test";
import assert from "node:assert/strict";
import { changeSlot } from "../src/adjust.js";
import { schedule } from "../src/domain.js";

const date = "2026-03-08";
const state = {
  tasks: [{ id: "a", duration: 60, deadline: date, elementId: "garden" }, { id: "b", duration: 30 }],
  blocks: [{ id: "keep", taskId: "a", date, start: 540 }, { taskId: "b", date, start: 600 }],
};
const [source] = schedule(state, date);
const slot = { date, start: 480, duration: 5 };

test("inclusive deadline, exact window edges and adjacent slots preserve metadata", () => {
  for (const [start, duration] of [[480, 5], [480, 120], [1020, 180]]) {
    const next = changeSlot(state, source, { ...slot, start, duration });
    assert.deepEqual(next.blocks[0], { ...state.blocks[0], start });
    assert.deepEqual(next.tasks[0], { ...state.tasks[0], duration });
    assert.deepEqual(next.blocks[1], state.blocks[1]);
  }
});

test("reject invalid local dates, deadline, duration, conflict and outside hours", () => {
  for (const edit of [{ date: "2026-03-09" }, { date: "2026-02-29" }, { start: 479 },
    { start: 1196 }, { start: 500.5 }, { duration: 4 }, { duration: 181 }, { start: 596 }])
    assert.throws(() => changeSlot(state, source, { ...slot, ...edit }));
});

test("refuse Focus, stale metadata and multiple links", () => {
  for (const patch of [{ focus: { active: { taskId: "a" } } },
    { tasks: [{ ...source.task, elementId: "new" }] },
    { blocks: [...state.blocks, { ...state.blocks[0], id: "extra" }] }])
    assert.throws(() => changeSlot({ ...state, ...patch }, source, slot));
});

test("undo validates the actual saved edit and checks newly occupied time", () => {
  const next = changeSlot(state, source, slot);
  const [saved] = structuredClone(schedule(next, date));
  const original = { date, start: 540, duration: 60 };
  assert.deepEqual(changeSlot(next, saved, original), state);
  next.blocks[1].start = 550;
  const snapshot = structuredClone(next);
  assert.throws(() => changeSlot(next, saved, original), /Overlaps/);
  assert.deepEqual(next, snapshot);
  next.tasks[0].duration = 10;
  assert.throws(() => changeSlot(next, saved, original), /changed/);
});
