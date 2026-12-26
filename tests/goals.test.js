import test from "node:test";
import assert from "node:assert/strict";
import { addGoal, archiveGoal, choosePrimary, editGoal, goalId, goals, linkedTasks, setVision, workLabels } from "../src/goals.js";
import { cycle } from "../src/milestones.js";
import { confirmGoal, day, setArchived, startFocus, toggle } from "../src/domain.js";
import { legacyDemo } from "./fixtures/legacy-demo.js";
import { exportFile, importFile } from "../src/backup.js";
import { load, save, updatePlanner, starterPlanner, replaceCurrent } from "../src/storage.js";

const start = new Date(2028, 1, 28, 23, 55);
const draft = { objective: " Swim 500 m ", area: " Health ", taskIds: [], elementIds: [] };
const legacy = () => legacyDemo(start);
const sample = () => addGoal(legacy(), "swim", { ...draft, taskIds: ["mix"], elementIds: ["atlas"] });
function store(raw) {
  return { getItem: () => raw, setItem: (_, next) => { raw = next; } };
}

test("single-goal v1 reads are inert, IDs and all links survive priority changes and rollback", () => {
  const state = startFocus(legacy(), "mix", start, "active");
  const raw = JSON.stringify(state), storage = store(raw);
  const old = exportFile(raw, "personal");
  const loaded = load(storage);
  assert.equal(storage.getItem(), raw);
  const id = goalId(loaded.goal);
  const updated = setVision(addGoal(loaded, "swim", draft), "  Stay active while creating music.  ");
  assert.equal(updated.cycle.vision, "Stay active while creating music.");
  assert.equal(updated.goal.id, id);
  const switched = choosePrimary(updated, "swim");
  assert.equal(switched.goal.area, "Health");
  assert.equal(switched.goal.objective, "Swim 500 m");
  assert.deepEqual(linkedTasks(switched.cycle.otherGoals[0]), ["steps"]);
  assert.deepEqual(switched.cycle.otherGoals[0].milestones, state.goal.milestones);
  assert.ok(workLabels(switched, "taskIds").get("steps").includes("Milestone · Map the first three sounds"));
  assert.deepEqual(choosePrimary(switched, id), updated);
  for (const key of ["tasks", "elements", "notes", "blocks", "focus", "tags"])
    assert.deepEqual(switched[key], state[key]);
  const after = JSON.stringify(switched);
  assert.deepEqual(importFile(exportFile(after, "personal")).data, switched);
  replaceCurrent(raw, after, storage);
  assert.deepEqual(load(storage), switched);
  replaceCurrent(after, raw, storage);
  assert.equal(storage.getItem(), raw);
  assert.equal(exportFile(raw, "personal"), old);
});

test("one local 84-day window through DST, leap day, year boundary and later goal edits", () => {
  for (const now of [start, new Date(2028, 9, 29, 0, 5), new Date(2028, 11, 31, 23, 59)]) {
    const empty = { elements: [], tasks: [], blocks: [] };
    const first = addGoal(empty, "one", draft, now);
    assert.deepEqual(first.cycle, { startDate: day(now), endDate: day(now, 84), otherGoals: [], vision: "" });
    const later = n => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
    const second = addGoal(first, "two", { ...draft, objective: "Walk 5 km" }, later(43));
    const updated = editGoal(choosePrimary(second, "two"), "one", { ...draft, objective: "Swim 1 km" });
    assert.equal(updated.cycle.otherGoals[0].id, "one");
    for (const g of goals(updated)) {
      assert.equal(g.endDate, day(now, 84));
      assert.equal(cycle(g.endDate, later(83)), "Week 12 of 12 · 1 day left");
      assert.equal(cycle(g.endDate, later(84)), "Due today");
      assert.equal(cycle(g.endDate, later(85)), "Cycle ended");
    }
    assert.deepEqual(updated.blocks, []);
    assert.deepEqual(updated.tasks, []);
  }
  assert.throws(() => confirmGoal(starterPlanner(), "Goal", { action: "Swim", elementId: "study",
    duration: 25, slot: { date: day(start, 85), start: 600 } }, "task", start), /12-week/);
  assert.throws(() => setVision({ ...legacy(), goal: { objective: "No deadline" } }, "vision"));
});

test("explicit links survive archives, do not infer other tasks or change priorities", () => {
  const state = sample(), before = JSON.stringify(state);
  const archived = archiveGoal(state, "swim", true);
  assert.throws(() => archiveGoal(state, state.goal.id, true));
  assert.throws(() => choosePrimary(archived, "swim"));
  assert.throws(() => choosePrimary(state, "missing"));
  assert.throws(() => addGoal(state, state.goal.id, { ...draft, objective: "Different" }));
  assert.throws(() => addGoal(state, "third", draft));
  assert.deepEqual(archiveGoal(archived, "swim", false), state);
  assert.equal(JSON.stringify(state), before);
  const next = setArchived(state, "atlas", true);
  assert.ok(workLabels(next, "elementIds").get("atlas").includes("Goal · Swim 500 m"));
  assert.ok(workLabels(next, "taskIds").get("mix").includes("Goal · Swim 500 m"));
  assert.throws(() => addGoal(next, "new", { ...draft, objective: "New", elementIds: ["atlas"] }));
  const edited = editGoal(next, "swim", { ...draft, elementIds: ["atlas"] });
  assert.equal(workLabels(edited, "taskIds").get("mix")?.includes("Goal · Swim 500 m") ?? false, false);
  assert.deepEqual(edited.tasks, state.tasks);
  assert.deepEqual(toggle(edited, "steps").cycle, edited.cycle);
});

test("malformed goals and secondary milestones fail before storage, export or import", () => {
  for (const change of [
    s => delete s.goal, s => s.goal.archived = true, s => s.goal.id = "steps",
    s => s.goal.objective = " ", s => s.goal.endDate = "2028-05-21",
    s => s.cycle.startDate = "2028-02-29", s => s.cycle.endDate = "2028-02-30",
    s => s.cycle.vision = [], s => s.cycle.hidden = true, s => s.cycle.otherGoals = null,
    s => s.cycle.otherGoals.push(null), s => s.goal.taskIds.push("missing"),
    s => s.goal.elementIds.push("missing"), s => s.goal.taskIds.push("mix"),
    s => s.goal.progress = 75, s => s.goal.area = {}, s => s.goal.firstTaskId = "mix",
    s => s.cycle.otherGoals[0].milestones[0].taskIds.push("missing"),
    s => s.cycle.otherGoals[0].milestones[0].due = "2028-05-23",
  ]) {
    const data = choosePrimary(sample(), "swim");
    change(data);
    const raw = JSON.stringify(data), storage = store(raw);
    assert.throws(() => load(storage), String(change));
    assert.throws(() => save(data, storage));
    assert.throws(() => updatePlanner(legacy, storage));
    assert.throws(() => exportFile(raw, "personal"));
    assert.throws(() => importFile(JSON.stringify({ schema: "sophia.v1", version: 1, workspace: "personal", data })));
    assert.equal(storage.getItem(), raw);
  }
});
