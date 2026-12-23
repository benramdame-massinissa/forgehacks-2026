import test from "node:test";
import assert from "node:assert/strict";
import { validate, editTask, toggle } from "../src/domain.js";
import { prepareReview } from "../src/server-proposal.js";

const state = { tasks: [], blocks: [], goal: { firstTaskId: "a" }, focus: { history: ["a"] } };
const task = { action: "Frame prints", duration: 30, elementId: "studio",
  slot: { date: "2028-03-01", start: 540 } };

test("Civil deadlines and priority survive partial edits, completion and reopening", () => {
  const s = validate(state, { ...task, deadline: "2028-02-29", priority: "high" }, "a");
  assert.deepEqual(toggle(toggle(s, "a"), "a"), s);
  assert.deepEqual(editTask(s, "a", task), s);
  const later = editTask(s, "a", { ...task, deadline: "2028-03-03" });
  assert.equal(later.tasks[0].deadline, "2028-03-03");
  assert.deepEqual(later.blocks, s.blocks);
  assert.deepEqual(editTask(later, "a", { ...task, deadline: "", priority: "" }), validate(state, task, "a"));
});

test("Bad dates, priorities and schedule conflicts never apply partial changes", () => {
  const s = validate(validate(state, task, "a"), { ...task, slot: { ...task.slot, start: 600 } }, "b");
  const before = structuredClone(s);
  for (const deadline of ["2027-02-29", "2028-02-31", "0000-01-01", "2028-3-3", null, 3])
    assert.throws(() => editTask(s, "a", { ...task, deadline }), /deadline/);
  for (const priority of ["urgent", null, 1, []])
    assert.throws(() => validate(state, { ...task, priority }, "a"), /priority/);
  assert.throws(() => editTask(s, "b", { ...task, priority: "low", deadline: "2028-03-01" }), /free time/);
  assert.deepEqual(s, before);
});

test("Offline matches current names and empty catalogs never send a request", async t => {
  const elements = [{ id: "old", group: "Projects", name: "Winter show", archived: true },
    { id: "other", group: "Areas", name: "Work" }, { id: "art", group: "Resources", name: "Winter show" }];
  const input = { state: { ...state, elements }, raw: "Plan Winter show", now: new Date().toISOString() };
  const request = t.mock.method(globalThis, "fetch", async () => { throw Error(); });
  assert.equal((await prepareReview("offline", input)).draft.elementId, "art");
  elements.length = 0;
  for (const mode of ["offline", "ai", "manual"])
    assert.deepEqual(await prepareReview(mode, input), { draft: null, reasons: ["empty"] });
  assert.equal(request.mock.callCount(), 0);
});
