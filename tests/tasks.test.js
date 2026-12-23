import test from "node:test";
import assert from "node:assert/strict";
import { editTask, elements, setArchived, toggle, validate } from "../src/domain.js";

const draft = { action: "Research", elementId: "study", duration: 30,
  slot: { date: "2026-07-14", start: 540 } };
const initial = validate({ tasks: [], blocks: [], elements }, draft, "a");
const state = validate(initial, { ...draft, slot: { ...draft.slot, start: 585 } }, "b");
state.blocks[0].id = "original";
state.goal = { firstTaskId: "a" };
state.focus = { active: { taskId: "a" }, sessions: [{ taskId: "a", plannedMinutes: 30 }] };

test("edit keeps identity, goal, session snapshots and unrelated work", () => {
  const before = structuredClone(state);
  const updated = editTask(state, "a", { action: "  Read  ", duration: 55, elementId: "library",
    slot: { date: "2026-07-15", start: 585, id: "ignored" } });
  assert.deepEqual(updated.tasks[0], { id: "a", action: "Read", duration: 55, elementId: "library", done: false });
  assert.deepEqual(updated.blocks[0], { id: "original", taskId: "a", date: "2026-07-15", start: 585 });
  assert.equal(updated.tasks[1], state.tasks[1]);
  assert.equal(updated.blocks[1], state.blocks[1]);
  assert.equal(updated.goal, state.goal);
  assert.equal(updated.focus, state.focus);
  assert.deepEqual(state, before);
});

test("reject conflicting, invalid and out-of-hours edits atomically, allow adjacency", () => {
  const before = structuredClone(state);
  for (const patch of [{ duration: 46 }, { slot: { ...draft.slot, start: 590 } },
    { slot: { ...draft.slot, start: 1180 } }, { slot: { ...draft.slot, date: "2026-02-30" } },
    { duration: 4 }, { duration: 10.1 }, { action: " " }, { elementId: "missing" }]) {
    assert.throws(() => editTask(state, "a", { ...draft, ...patch }));
    assert.deepEqual(state, before);
  }
  assert.equal(editTask(state, "a", { ...draft, duration: 45 }).tasks[0].duration, 45);
});

test("retain archived links while editing, disallow new archived assignments", () => {
  const archived = setArchived(state, "study", true);
  assert.equal(editTask(archived, "a", draft).tasks[0].elementId, "study");
  const changed = editTask(archived, "a", { ...draft, elementId: "club" });
  assert.throws(() => editTask(changed, "a", draft));
  assert.throws(() => validate(archived, { ...draft, slot: { ...draft.slot, start: 660 } }, "c"));
});

test("complete and reopen preserve legacy data and all calendar and focus links", () => {
  const legacy = { ...state, elements: undefined, extra: "legacy" };
  const done = toggle(legacy, "a");
  assert.equal(done.tasks[0].done, true);
  for (const key of ["blocks", "focus", "goal"]) assert.equal(done[key], legacy[key]);
  assert.deepEqual(toggle(done, "a"), legacy);
  assert.deepEqual(editTask(legacy, "a", draft), legacy);
});
