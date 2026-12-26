import test from "node:test";
import assert from "node:assert/strict";
import { goalWeek } from "../src/goal-plan.js";
import { addGoal, choosePrimary, editGoal } from "../src/goals.js";
import { day, snapshot } from "../src/domain.js";
import { starterPlanner } from "../src/storage.js";

const start = new Date(2028, 11, 31, 8);
const sunday = day(start), monday = day(start, 1);
const draft = { objective: "Pass three exams", area: "Study", taskIds: [], elementIds: [] };
const seed = () => {
  const state = starterPlanner();
  state.blocks[0].date = sunday;
  state.blocks[1].date = monday;
  return state;
};

test("no primary, no links and orphan legacy links cannot add work", () => {
  const state = seed();
  assert.equal(goalWeek(state, sunday), null);
  const empty = addGoal(state, "one", draft, start);
  for (const planner of [empty, { ...state, goal: { objective: "Read", firstTaskId: "gone" } }]) {
    const plan = goalWeek(planner, sunday);
    assert.deepEqual(plan.dates, []);
    assert.deepEqual(plan.unscheduled, []);
    assert.deepEqual(plan.elements, []);
    assert.equal(plan.days.length, 7);
  }
});

test("only direct links, including the legacy anchor, follow priority and edits without changing data", () => {
  const state = seed();
  state.goal = { objective: "Read 5 books", firstTaskId: "lecture", endDate: day(start, 84),
    milestones: [{ id: "m", title: "Read one", due: monday, taskIds: ["sport"], elementIds: ["club"] }] };
  const initial = JSON.stringify(state);
  assert.deepEqual(goalWeek(state, monday).dates, [sunday]);
  assert.deepEqual(goalWeek(state, sunday).elements, []);
  assert.equal(JSON.stringify(state), initial);
  const first = addGoal(state, "exam", { ...draft, elementIds: ["study"], taskIds: ["sport"] });
  const second = choosePrimary(first, "exam");
  const plan = goalWeek(second, sunday);
  assert.deepEqual(plan.dates, [monday]);
  assert.deepEqual(plan.elements.map(e => e.id), ["study"]);
  assert.deepEqual(plan.unscheduled, []);
  assert.equal(plan.days.flatMap(d => d.blocks).length, 0);
  assert.equal(goalWeek(second, monday).days[0].blocks[0].task, state.tasks[1]);
  const edited = editGoal(second, "exam", { ...draft, taskIds: ["lecture"] });
  assert.deepEqual(goalWeek(edited, monday).dates, [sunday]);
  for (const key of ["tasks", "blocks", "focus", "elements"]) assert.deepEqual(edited[key], state[key]);
});

test("local weeks retain Calendar order, completed work and unscheduled deadlines across a year boundary", () => {
  const state = seed();
  state.tasks.push({ ...state.tasks[0], id: "paper", done: true },
    { ...state.tasks[0], id: "essay", deadline: sunday });
  state.blocks.push({ taskId: "paper", date: sunday, start: 480 });
  const planner = addGoal(state, "one", { ...draft, taskIds: ["lecture", "paper", "essay", "sport"] }, start);
  const before = JSON.stringify(planner);
  const plan = goalWeek(planner, sunday);
  assert.deepEqual(plan.days.map(d => d.date), Array.from({ length: 7 }, (_, i) => day(start, i - 6)));
  assert.deepEqual(plan.days[6].blocks.map(b => b.taskId), ["paper", "lecture"]);
  assert.deepEqual(plan.unscheduled.map(t => t.id), ["essay"]);
  assert.deepEqual(plan.dates, [sunday, monday]);
  assert.equal(snapshot(planner, start).next.taskId, "lecture");
  assert.equal(snapshot(planner, start).following.taskId, "sport");
  assert.equal(JSON.stringify(planner), before);
});

test("linked archived subtasks keep their own bookings without adding siblings or future repeats to the plan", () => {
  const state = seed();
  const parent = state.tasks[0];
  state.tasks.push({ ...parent, id: "a", parentId: parent.id }, { ...parent, id: "b", parentId: parent.id },
    { ...parent, id: "later", previousId: "sport", seriesId: "sport" });
  state.blocks.push({ taskId: "a", date: sunday, start: 500 }, { taskId: "b", date: sunday, start: 510 });
  const planner = addGoal(state, "exam", { ...draft, taskIds: ["a", "sport"] }, start);
  parent.familyArchived = true;
  const plan = goalWeek(planner, sunday);
  assert.deepEqual(plan.days[6].blocks.map(b => b.taskId), ["a"]);
  assert.match(plan.title(plan.days[6].blocks[0].task), /Archived/);
  assert.deepEqual(plan.unscheduled, []);
  assert.equal(snapshot(planner, start).next.taskId, "sport");
  assert.equal(snapshot(planner, start).following, null);
});
