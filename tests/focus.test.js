import test from "node:test";
import assert from "node:assert/strict";
import { startFocus, finishFocus, elapsedSeconds, elements } from "../src/domain.js";
import { load } from "../src/storage.js";

const legacy = {
  tasks: [{ id: "a", action: "Draft", elementId: "studio", duration: 25, done: false }],
  blocks: [{ taskId: "a", date: "2026-07-01", start: 600 }],
  goal: { firstTaskId: "a", objective: "Write", endDate: "2026-09-23" },
  onboarding: "confirmed", elements,
};
const read = data => load({ getItem: () => JSON.stringify(data), setItem: assert.fail });
const initial = read(legacy);
const now = new Date("2026-07-01T10:00:00Z");
const running = startFocus(initial, "a", now, "one");

test("v1 defaults absent or corrupt focus only and preserves active with history", () => {
  for (const focus of [undefined, null, {}, { active: {}, sessions: [] },
    { active: null, sessions: [{}] }, { active: null, sessions: "bad" }])
    assert.deepEqual(read({ ...legacy, focus }), { ...legacy, focus: { active: null, sessions: [] } });
  const next = startFocus(finishFocus(running, "one", "deferred", now), "a", now, "two");
  assert.deepEqual(read(next), next);
});

test("only pending tasks start and only the active id can finish once", () => {
  assert.throws(() => startFocus(initial, "missing"));
  assert.throws(() => startFocus(running, "a"));
  assert.throws(() => finishFocus(running, "other", "completed"));
  assert.throws(() => finishFocus(running, "one", "paused"));
  const done = finishFocus(running, "one", "completed", new Date(+now + 1501999));
  assert.equal(done.tasks[0].done, true);
  assert.equal(done.blocks, running.blocks);
  assert.deepEqual(done.focus, { active: null, sessions: [{
    id: "one", taskId: "a", plannedMinutes: 25, startedAt: now.toISOString(),
    endedAt: "2026-07-01T10:25:01.999Z", actualSeconds: 1501, outcome: "completed",
  }] });
  assert.throws(() => finishFocus(done, "one", "completed"));
  assert.throws(() => startFocus(done, "a"));
});

test("completion preserves already done and missing tasks", () => {
  for (const tasks of [[], [{ ...legacy.tasks[0], done: true }]]) {
    const done = finishFocus({ ...running, tasks }, "one", "completed", now);
    assert.deepEqual(done.tasks, tasks);
    assert.equal(done.focus.sessions.length, 1);
  }
});

test("clock rollback clamps elapsed and journal without changing plans", () => {
  const before = new Date(+now - 1000);
  assert.equal(elapsedSeconds(running.focus.active, before), 0);
  for (const outcome of ["deferred", "abandoned"]) {
    const changed = { ...running, tasks: [{ ...legacy.tasks[0], duration: 40 }] };
    const result = finishFocus(changed, "one", outcome, before);
    assert.equal(result.tasks, changed.tasks);
    assert.equal(result.blocks, changed.blocks);
    const [entry] = result.focus.sessions;
    assert.equal(entry.actualSeconds, 0);
    assert.equal(entry.plannedMinutes, 25);
    assert.equal(entry.outcome, outcome);
  }
});
