import test from "node:test";
import assert from "node:assert/strict";
import { demoPlanner } from "../src/demo.js";
import { day, captureElements, dailyFocusReview, schedule, fits, snapshot, clock } from "../src/domain.js";
import { candidates, suggest, confirmSlot } from "../src/replan.js";
import { exportFile, importFile } from "../src/backup.js";
import { goalWeek } from "../src/goal-plan.js";
import { goals, linkedTasks } from "../src/goals.js";
import { remindersFor } from "../src/reminders.js";
import { approved } from "../src/note-plan.js";
import { load } from "../src/storage.js";
import { legacyDemo } from "./fixtures/legacy-demo.js";

for (const date of ["2026-03-08", "2026-12-31", "2028-02-29", "2028-11-05"]) {
  test("Linked demo across local date boundaries " + date, () => {
    for (const time of ["00:00", "08:24", "08:25", "09:59", "10:00", "14:00", "17:30", "23:59"]) {
      const now = new Date(date + "T" + time);
      const state = demoPlanner(now);
      assert.deepEqual(state, demoPlanner(now));
      const { cycle, goal, tasks, blocks, notes, focus } = state;
      const firstDay = time < "08:25" ? -1 : 0;
      assert.equal(cycle.startDate, day(now, firstDay));
      assert.equal(cycle.endDate, day(now, firstDay + 84));
      assert.equal(goal.objective, "Get 16/20 on the Probability and Statistics exam");
      assert.ok(cycle.vision.includes("bike"));
      assert.deepEqual(goals(state).map(g => g.area), ["Studies", "Studies", "Health", "Money"]);
      for (const g of goals(state)) {
        assert.equal(g.endDate, cycle.endDate);
        assert.ok(linkedTasks(g).length && g.elementIds.length);
        for (const id of linkedTasks(g))
          assert.ok(g.elementIds.includes(tasks.find(t => t.id === id).elementId));
      }
      const active = captureElements(state);
      for (const task of tasks) {
        assert.ok(task.example && task.deadline >= cycle.startDate && task.deadline <= cycle.endDate);
        assert.ok(active.some(e => e.id === task.elementId));
        const source = task.parentId ? tasks.find(t => t.id === task.parentId) : task;
        if (task.parentId) assert.ok(task.deadline <= source.deadline);
        const note = notes.find(n => n.id === source.sourceNoteId);
        assert.equal(note.elementId, task.elementId);
        assert.ok(note.updatedAt <= now.getTime() && note.body.includes(source.action));
        assert.ok(approved(state, note, source.action));
      }
      const archive = state.elements.find(e => e.archived);
      assert.ok(!active.includes(archive));
      assert.ok(notes.some(n => n.elementId === archive.id));
      for (const offset of [0, 1]) assert.ok(schedule(state, day(now, offset)).length);
      for (const block of blocks) {
        const task = tasks.find(t => t.id === block.taskId);
        if (task.id === "tour") {
          assert.equal(block.date, day(now, -3));
          assert.ok(task.done && new Date(task.sourceRevision) <= new Date(block.date + "T11:00"));
        } else assert.ok(block.date >= cycle.startDate && block.date <= task.deadline);
        assert.ok(fits(schedule(state, block.date, task.id), block.start, task.duration));
        if (task.id.endsWith("-exam")) {
          assert.ok(block.date >= day(now, 70));
          assert.ok(![0, 6].includes(new Date(block.date + "T12:00").getDay()));
        }
      }
      const { next, following } = snapshot(state, now);
      assert.deepEqual([next.taskId, following.taskId], ["cards", "corrections"]);
      assert.ok(!next.ongoing && following.date <= day(now, 1));
      const plan = goalWeek(state, next.date);
      assert.ok(plan.days.some(d => d.blocks.some(b => b.taskId === next.taskId)));
      assert.deepEqual(plan.unscheduled.map(t => t.id), ["questions"]);
      assert.deepEqual(remindersFor(state, now.getTime()).map(r => r.status), ["Upcoming", "Upcoming"]);

      const session = focus.sessions[0];
      const block = blocks.find(b => b.taskId === session.taskId);
      assert.equal(session.taskId, goal.firstTaskId);
      assert.equal(session.startedAt, new Date(block.date + "T" + clock(block.start)).toISOString());
      assert.equal(session.actualSeconds, 25 * 60);
      assert.ok(Date.parse(session.endedAt) <= now.getTime());
      const review = dailyFocusReview(state, new Date(session.endedAt));
      assert.equal(review.counts.completed, 1);
      assert.equal(dailyFocusReview(state, now).counts.completed, firstDay === 0 ? 1 : 0);
      assert.ok(tasks.some(t => t.done && t.id === session.taskId && t.action === review.rows[0].title));
      const choice = candidates(state, now).find(c => !c.block && c.task.deadline > day(now));
      const planned = confirmSlot(state, choice, suggest(state, choice, now), now);
      assert.equal(planned.blocks.length, blocks.length + 1);
      assert.deepEqual(importFile(exportFile(JSON.stringify(state), "demo")).data, state);
    }
  });
}

test("edited single-goal demo stays byte-identical across load and backup", () => {
  const state = legacyDemo(new Date(2028, 1, 28, 12));
  state.tasks[1].action = "My own edited recording plan";
  const raw = JSON.stringify(state);
  assert.equal(JSON.stringify(load({ getItem: () => raw, setItem: assert.fail })), raw);
  assert.equal(JSON.stringify(importFile(exportFile(raw, "demo")).data), raw);
});
