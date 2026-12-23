import test from "node:test";
import assert from "node:assert/strict";
import { weekOf } from "../src/domain.js";

test("Sunday selects the preceding Monday across New Year", () => {
  const week = weekOf({ blocks: [] }, "2027-01-03");
  assert.deepEqual(week.map(d => d.date), [
    "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31",
    "2027-01-01", "2027-01-02", "2027-01-03",
  ]);
  assert.ok(week.every(d => !d.blocks.length));
});

test("week groups by civil date, orders ties by task ID and preserves Done", () => {
  const date = "2026-11-01";
  const state = {
    tasks: ["a", "b", "c"].map(id => ({ id, done: id === "a" })),
    blocks: [
      { date, taskId: "b", start: 600 },
      { date, taskId: "a", start: 600 },
      { date, taskId: "c", start: 480 },
      { date: "2026-11-02", taskId: "outside", start: 540 },
    ],
  };
  const original = structuredClone(state);
  const week = weekOf(state, "2026-10-26");
  assert.equal(week[6].date, date);
  assert.deepEqual(week[6].blocks.map(b => b.task.id), ["c", "a", "b"]);
  assert.equal(week[6].blocks[1].task.done, true);
  assert.deepEqual(state, original);
});
