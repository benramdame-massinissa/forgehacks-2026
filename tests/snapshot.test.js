import test from "node:test";
import assert from "node:assert/strict";
import { day, elements, snapshot, validate } from "../src/domain.js";

const now = new Date(2026, 6, 1, 10, 0);
const empty = { tasks: [], blocks: [] };

test("C1–C2 shared tasks affect zone progress but never membership", () => {
  const state = validate(empty, {
    action: "Prepare report", elementId: "study", duration: 30,
    slot: { date: day(now), start: 660 },
  }, "report");
  state.tasks.push({ id: "practice", elementId: "club", done: true });
  const { zones } = snapshot(state, now);
  assert.deepEqual(zones.map((z) => z.members.length), [1, 2, 1, 1]);
  assert.deepEqual(zones.flatMap((z) => z.members), elements);
  assert.deepEqual([zones[1].completed, zones[1].linked], [1, 2]);
});

test("C3 in progress before future starts, incomplete only, stable ID ties and empty", () => {
  const blocks = [
    ["tomorrow", 480, 1], ["past", 1000, -1], ["done", 601, 0],
    ["current", 600, 0], ["earlier", 590, 0], ["z", 610, 0], ["a", 610, 0],
  ].map(([taskId, start, offset]) => ({ taskId, start, date: day(now, offset) }));
  const tasks = blocks.map(({ taskId }) => ({ id: taskId, duration: 10, done: taskId === "done" }));
  const state = { tasks, blocks };
  const before = structuredClone(state);
  assert.equal(snapshot(state, now).next.task.id, "current");
  assert.equal(snapshot(state, new Date(2026, 6, 1, 10, 9)).next.task.id, "current");
  const later = new Date(2026, 6, 1, 10, 10);
  assert.equal(snapshot(state, later).next.task.id, "a");
  assert.deepEqual(state, before);
  assert.equal(snapshot({ tasks, blocks: blocks.reverse() }, later).next.task.id, "a");
  assert.equal(snapshot(state, new Date(2026, 6, 1, 10, 20)).next.task.id, "tomorrow");
  assert.equal(snapshot(state, new Date(2026, 6, 2, 8, 10)).next, null);
  assert.equal(snapshot(empty, now).next, null);
});

test("C4 empty zones stay in order with no invented work", () => {
  const { zones } = snapshot(empty, now, []);
  assert.deepEqual(zones.map((z) => z.group), ["Projects", "Areas", "Resources", "Archives"]);
  assert.ok(zones.every((z) => !z.members.length && !z.completed && !z.linked));
});

test("C1 an archive flag takes precedence over the original group exactly once", () => {
  const catalog = elements.map((e) => ({ ...e, archived: e.id === "study" }));
  const { zones } = snapshot(empty, now, catalog);
  assert.deepEqual(zones.map((z) => z.members.map((e) => e.id)),
    [["studio"], ["club"], ["library"], ["study", "past"]]);
  assert.equal(zones.flatMap((z) => z.members).length, catalog.length);
});
