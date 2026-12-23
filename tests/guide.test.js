import test from "node:test";
import assert from "node:assert/strict";
import { cycle, dailyLesson, guideChange, resourceId, reviseGoal, saveGuide } from "../src/guide.js";
import { setArchived } from "../src/domain.js";
import { changeNote } from "../src/notes.js";

const legacy = {
  onboarding: "confirmed",
  goal: { objective: "Publish", endDate: "2026-05-31", firstTaskId: "first" },
  tasks: [{ id: "first" }], blocks: [{ taskId: "first" }], focus: { history: [] },
  elements: [], notes: [{ id: "keep" }],
};

test("suggestions count local midnights and stop after seven days", () => {
  const start = "2026-03-07";
  assert.equal(dailyLesson(start, new Date(2026, 2, 6)), null);
  assert.equal(dailyLesson(start, new Date(2026, 2, 7, 23, 59)), 0);
  assert.equal(dailyLesson(start, new Date(2026, 2, 8)), 1);
  assert.equal(dailyLesson(start, new Date(2026, 2, 13)), 6);
  assert.equal(dailyLesson(start, new Date(2026, 2, 14)), null);
});

test("pause and resume only touch guide state", () => {
  const first = guideChange(legacy, { index: 4, done: [2], open: true }, new Date(2026, 2, 7));
  const paused = guideChange(first, { open: false });
  assert.deepEqual(guideChange(paused, { open: true }), first);
  const { guide, ...rest } = paused;
  assert.equal(guide.started, "2026-03-07");
  assert.deepEqual(rest, legacy);
});

test("edits preserve cycle, task and history and reject stale edits", () => {
  const next = reviseGoal(legacy, "  Share  ", legacy.goal);
  assert.deepEqual(next, { ...legacy, goal: { ...legacy.goal, objective: "Share" } });
  assert.throws(() => reviseGoal(next, "Edit", legacy.goal));
  assert.throws(() => reviseGoal(next, " ", next.goal));
  const end = next.goal.endDate;
  assert.equal(cycle(end, new Date(2026, 2, 15)), "Week 2 of 12 · 77 days left");
  assert.equal(cycle(end, new Date(2026, 4, 30)), "Week 12 of 12 · 1 day left");
  assert.equal(cycle(end, new Date(2026, 4, 31)), "Due today");
  assert.equal(cycle(end, new Date(2026, 5, 1)), "Cycle ended");
  assert.equal(cycle(undefined), "");
});

test("save once, retain edits through archive and restore, refuse ID collisions", () => {
  const saved = saveGuide(legacy);
  assert.equal(saved.elements.length, 1);
  assert.equal(saved.notes.length, 8);
  assert.equal(saved.notes[0], legacy.notes[0]);
  assert.match(saved.notes[5].body, /==Sketch two layouts.==/);
  const note = saved.notes[1];
  const edited = changeNote(saved, resourceId, note.id, note, { ...note, body: "Custom" });
  const archived = setArchived(edited, resourceId, true);
  assert.throws(() => changeNote(archived, resourceId, note.id, edited.notes[1], note));
  assert.equal(saveGuide(archived), archived);
  const restored = setArchived(archived, resourceId, false);
  assert.equal(saveGuide(restored).notes[1].body, "Custom");
  assert.throws(() => saveGuide({ ...legacy, notes: [note] }));
  assert.throws(() => saveGuide({ ...legacy, elements: saved.elements }));
});
