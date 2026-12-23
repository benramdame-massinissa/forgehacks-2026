import test from "node:test";
import assert from "node:assert/strict";
import { load } from "../src/storage.js";
import { captureElements, day, elements, snapshot, validate } from "../src/domain.js";

const now = new Date(2026, 6, 1, 10, 0);
const empty = { tasks: [], blocks: [] };

test("C1–C2 linked tasks never affect membership", () => {
  const state = validate(empty, {
    action: "Prepare report", elementId: "study", duration: 30,
    slot: { date: day(now), start: 660 },
  }, "report");
  state.tasks.push({ id: "practice", elementId: "club", done: true });
  const { zones } = snapshot(state, now);
  assert.deepEqual(zones.map((z) => z.count), [1, 2, 1, 1]);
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
  const { zones } = snapshot({ ...empty, elements: [] }, now);
  assert.deepEqual(zones.map((z) => z.group), ["Projects", "Areas", "Resources", "Archives"]);
  assert.ok(zones.every((z) => z.count === 0));
});

test("C1 an archive flag takes precedence over the original group exactly once", () => {
  const catalog = elements.map((e) => ({ ...e, archived: e.id === "study" }));
  const { zones } = snapshot({ ...empty, elements: catalog }, now);
  assert.deepEqual(zones.map((z) => z.count), [1, 1, 1, 2]);
  assert.equal(zones.reduce((sum, zone) => sum + zone.count, 0), catalog.length);
});

test("legacy migration preserves all links, choices and later catalog changes", () => {
  const legacy = {
    tasks: [{ id: "old", elementId: "missing", duration: 10 }],
    blocks: [{ taskId: "old", date: day(now), start: 480 }],
  };
  const storage = {
    data: JSON.stringify(legacy),
    getItem() { return this.data; },
    setItem(key, value) { this.data = value; },
  };
  const migrated = load(storage);
  assert.deepEqual(JSON.parse(storage.data), { ...legacy, elements });
  assert.deepEqual(captureElements(migrated), elements.slice(0, 4));
  migrated.elements[0].archived = true;
  migrated.elements.push({ id: "other", group: "Unknown" });
  const draft = { action: "Write", duration: 10, slot: { date: day(now), start: 600 } };
  for (const elementId of ["studio", "other", "missing", "past"])
    assert.throws(() => validate(migrated, { ...draft, elementId }, "new"), /category/);
  const updated = validate(migrated, { ...draft, elementId: "study" }, "new");
  assert.deepEqual(updated.elements, migrated.elements);
  assert.deepEqual(updated.tasks[0], legacy.tasks[0]);
  assert.deepEqual(updated.blocks[0], legacy.blocks[0]);
});
