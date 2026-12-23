import test from "node:test";
import assert from "node:assert/strict";
import { demoPlanner } from "../src/demo.js";
import { day, captureElements, dailyFocusReview, schedule, fits } from "../src/domain.js";
import { candidates, suggest, confirmSlot } from "../src/replan.js";

for (const now of [new Date(2026, 2, 8, 0, 30), new Date(2026, 11, 31, 21, 30)]) {
  test("Linked demo across local date boundaries " + day(now), () => {
    const state = demoPlanner(now);
    assert.deepEqual(state, demoPlanner(now));
    assert.equal(state.goal.endDate, day(now, 84));
    assert.ok(state.tasks.some(t => t.id === state.goal.firstTaskId && !t.done));
    const active = captureElements(state);
    for (const list of [state.tasks, state.elements, state.notes])
      assert.equal(new Set(list.map(item => item.id)).size, list.length);
    for (const task of state.tasks) {
      const note = state.notes.find(n => n.id === task.sourceNoteId);
      assert.equal(note.elementId, task.elementId);
      assert.equal(note.updatedAt, task.sourceRevision);
      assert.ok(note.body.includes(task.action));
      assert.ok(active.some(e => e.id === task.elementId));
    }
    const archive = state.elements.find(e => e.archived);
    assert.ok(!active.includes(archive));
    assert.ok(state.notes.some(n => n.elementId === archive.id));
    for (const offset of [0, 1]) assert.ok(schedule(state, day(now, offset)).length);
    for (const block of state.blocks) {
      const task = state.tasks.find(t => t.id === block.taskId);
      assert.ok(block.start >= 480 && block.start + task.duration <= 1200);
      assert.ok(fits(schedule(state, block.date, task.id), block.start, task.duration));
    }
    const review = dailyFocusReview(state, now);
    assert.equal(review.counts.completed, 1);
    assert.ok(Date.parse(review.rows[0].endedAt) <= now.getTime());
    assert.ok(state.tasks.some(t => t.done && t.id === state.focus.sessions[0].taskId && t.action === review.rows[0].title));
    const choice = candidates(state, now).find(c => !c.block && c.task.deadline > day(now));
    const planned = confirmSlot(state, choice, suggest(state, choice, now), now);
    assert.equal(planned.blocks.length, state.blocks.length + 1);
  });
}
