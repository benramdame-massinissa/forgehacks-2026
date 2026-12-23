import test from "node:test";
import assert from "node:assert/strict";
import { confirmGoal, elements } from "../src/domain.js";
import { load } from "../src/storage.js";

const now = new Date(2026, 0, 1, 10);
const legacy = {
  initialized: true,
  tasks: [{ id: "old", action: "Read", duration: 30, elementId: "study", done: false }],
  blocks: [{ taskId: "old", date: "2026-01-01", start: 660 }],
};
const proposal = {
  action: " Draft ", elementId: "studio", duration: 25,
  slot: { date: "2026-01-01", start: 630 },
};
const confirm = (state, changes = {}, objective = " Write ", id = "new") =>
  confirmGoal(state, objective, { ...proposal, ...changes }, id, now);

test("O2 invalid or stale confirmation leaves planner unchanged", () => {
  const state = structuredClone(legacy);
  for (const changes of [
    { action: " " }, { elementId: "missing" }, { elementId: "past" },
    ...[4, 181, 5.5].map(duration => ({ duration })),
    ...[479, 600, 640, 660, 1176].map(start => ({ slot: { ...proposal.slot, start } })),
    ...["2025-12-31", "2026-02-30"].map(date => ({ slot: { ...proposal.slot, date } })),
  ]) assert.throws(() => confirm(state, changes));
  assert.throws(() => confirm(state, {}, " "));
  assert.throws(() => confirm(state, {}, "Write", "old"));
  assert.deepEqual(state, legacy);
});

test("O3 one goal, task and block, even on repeat submission", () => {
  const saved = confirm({ ...legacy, onboarding: "dismissed" });
  assert.equal(saved.onboarding, "confirmed");
  assert.deepEqual(saved.goal, { objective: "Write", endDate: "2026-03-26", firstTaskId: "new" });
  assert.deepEqual(saved.tasks, [...legacy.tasks,
    { id: "new", action: "Draft", duration: 25, elementId: "studio", done: false }]);
  assert.deepEqual(saved.blocks, [...legacy.blocks, { taskId: "new", ...proposal.slot }]);
  assert.throws(() => confirm(saved, { slot: { ...proposal.slot, start: 720 } }, "Other", "other"));
});

test("O5 migration retains legacy data without inferring onboarding", () => {
  let value = JSON.stringify(legacy);
  const state = load({ getItem: () => value, setItem: (_, data) => { value = data; } });
  assert.deepEqual(JSON.parse(value), { ...legacy, elements });
  const result = confirm(state);
  assert.equal(result.initialized, true);
  assert.deepEqual(result.elements, elements);
  assert.deepEqual(result.tasks[0], legacy.tasks[0]);
  assert.deepEqual(result.blocks[0], legacy.blocks[0]);
});
