import test from "node:test";
import assert from "node:assert/strict";
import {
  createElement, updateElement, setArchived, captureElements, zoneElements,
  validate, move, toggle, progress, elements,
} from "../src/domain.js";

const state = { elements, tasks: [], blocks: [] };
const draft = { action: "Plan", duration: 10, elementId: "x", slot: { date: "2099-01-01", start: 600 } };

test("Only unique IDs, trimmed bounded names and active groups can be saved", () => {
  for (const id of ["", " ", null, 2, "studio", "past"])
    assert.throws(() => createElement(state, id, "Plan", "Projects"));
  for (const [name, group] of [["  ", "Areas"], [null, "Projects"], ["x".repeat(81), "Areas"],
    ["Plan", "Archives"], ["Plan", "Other"]]) {
    assert.throws(() => createElement(state, "x", name, group));
    assert.throws(() => updateElement(state, "study", name, group));
  }
  assert.throws(() => setArchived(state, "past", false));
  assert.throws(() => setArchived({ ...state, elements: [...elements, elements[0]] }, "studio", true));
  assert.throws(() => updateElement(state, "missing", "X", "Areas"));
});

test("Reclassification and archive preserve historic goal, task and block links", () => {
  const created = createElement(state, "x", "  Plans  ", "Projects");
  assert.equal(created.elements.at(-1).name, "Plans");
  const linked = { ...validate(created, draft, "task"), goal: { firstTaskId: "task" } };
  const changed = updateElement(linked, "x", " Ideas ", "Resources");
  const archived = setArchived(changed, "x", true);
  assert.deepEqual(zoneElements(archived, "Archives").at(-1),
    { id: "x", name: "Ideas", group: "Resources", archived: true });
  assert.equal(captureElements(archived).some(e => e.id === "x"), false);
  assert.throws(() => validate(archived, draft, "another"), /category/);
  assert.throws(() => updateElement(archived, "x", "Bad", "Areas"));
  assert.throws(() => setArchived(archived, "x", true));
  for (const key of ["tasks", "blocks", "goal"]) assert.equal(archived[key], linked[key]);
  const done = toggle(move(archived, "task", 720), "task");
  assert.equal(done.blocks[0].start, 720);
  const restored = setArchived(done, "x", false);
  assert.equal(zoneElements(restored, "Resources").at(-1).id, "x");
  assert.deepEqual(progress(restored, "x"), [1, 1]);
  assert.equal(created.elements.at(-1).group, "Projects");
});
