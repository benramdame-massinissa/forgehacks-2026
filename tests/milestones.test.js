import test from "node:test";
import assert from "node:assert/strict";
import { addMilestone, cycle, editMilestone, goalWindow, milestoneLinks, milestoneProgress,
  removeMilestone, setCompletion } from "../src/milestones.js";
import { day, setArchived, toggle } from "../src/domain.js";
import { archiveFamily } from "../src/subtasks.js";
import { reviseGoal } from "../src/guide.js";
import { exportFile, importFile, validateWorkspace } from "../src/backup.js";
import { load, save, starterPlanner, updatePlanner } from "../src/storage.js";

function planner() {
  const state = starterPlanner();
  state.goal = { objective: "Exhibit", firstTaskId: "lecture", endDate: "2028-05-22" };
  state.onboarding = "confirmed";
  return state;
}
const draft = { title: "First print", due: "2028-02-29", taskIds: ["lecture"], elementIds: ["study"] };
const sample = () => addMilestone(planner(), "first", draft);

test("12 exact local weeks across leap day, DST in both directions and New Year", () => {
  for (const [year, month, date] of [[2028, 1, 28], [2026, 9, 25], [2027, 11, 25]]) {
    const start = new Date(year, month, date);
    const end = day(start, 84);
    assert.deepEqual(goalWindow(end), { start: day(start), end });
    assert.equal(cycle(end, new Date(year, month, date - 1, 23, 59, 59)), "Starts " + day(start));
    for (let i = 0; i < 84; i++) {
      const expected = "Week " + (1 + Math.floor(i / 7)) + " of 12 · " +
        (84 - i) + (i === 83 ? " day" : " days") + " left";
      for (const hour of [0, 23])
        assert.equal(cycle(end, new Date(year, month, date + i, hour)), expected);
    }
    assert.equal(cycle(end, new Date(year, month, date + 84)), "Due today");
    assert.equal(cycle(end, new Date(year, month, date + 85)), "Cycle ended");
  }
  for (const end of [undefined, null, "2028-02-30", "2027-02-29", "bad"]) assert.equal(cycle(end), "");
});

test("goal window includes confirmation and deadline, milestones sort without mutating saved order", () => {
  let state = planner();
  assert.deepEqual(milestoneProgress(state).rows, []);
  state = addMilestone(state, "last", { ...draft, due: state.goal.endDate });
  state = addMilestone(state, "start", { ...draft, due: "2028-02-28" });
  assert.deepEqual(milestoneProgress(state).rows.map(r => r.milestone.id), ["start", "last"]);
  assert.deepEqual(state.goal.milestones.map(m => m.id), ["last", "start"]);
  for (const due of ["2028-02-27", "2028-05-23", "2028-04-31"])
    assert.throws(() => editMilestone(state, "last", { ...draft, due }), /date/);
  assert.throws(() => addMilestone(state, "last", draft), /duplicate/);
  assert.throws(() => addMilestone(starterPlanner(), "first", draft));
});

test("completion is independent of task counts, survives wording changes, and can be reversed exactly", () => {
  const state = sample();
  const next = toggle(state, "lecture");
  assert.equal(milestoneProgress(next).rows[0].tasksDone, 1);
  assert.equal(milestoneProgress(next).completed, 0);
  const completed = setCompletion(state, "first", "2028-05-25");
  assert.equal(milestoneProgress(completed).completed, 1);
  assert.equal(milestoneProgress(completed).rows[0].tasksDone, 0);
  assert.deepEqual(setCompletion(completed, "first", null), state);
  const revised = reviseGoal(completed, "Show two prints", completed.goal);
  const edited = editMilestone(revised, "first", { ...draft, title: "  Blue print  ", taskIds: [] });
  assert.equal(edited.goal.milestones[0].title, "Blue print");
  assert.equal(edited.goal.milestones[0].completedOn, "2028-05-25");
  assert.deepEqual(edited.tasks, state.tasks);
  assert.throws(() => setCompletion(state, "missing", null));
});

test("direct links count once per milestone, including archived families, separate from PARA membership", () => {
  const state = sample();
  state.tasks.push({ id: "child", action: "Set up", done: false, parentId: "lecture", elementId: "study", duration: 10 });
  const linked = addMilestone(state, "second", { ...draft, title: "Next", taskIds: ["lecture", "child"] });
  const done = toggle(linked, "child");
  const archived = setArchived(archiveFamily(done, "lecture", true), "study", true);
  validateWorkspace(archived);
  const [a, b] = milestoneProgress(archived).rows;
  assert.deepEqual([a.tasks.length, a.tasksDone, a.archivedTasks, a.archivedElements], [1, 0, 1, 1]);
  assert.deepEqual([b.tasks.length, b.tasksDone, b.archivedTasks, b.owners.length], [2, 1, 2, 1]);
  assert.deepEqual(milestoneLinks(archived, "taskIds").get("lecture"), ["First print", "Next"]);
  const restored = setArchived(archiveFamily(archived, "lecture", false), "study", false);
  assert.equal(milestoneProgress(restored).rows[1].archivedTasks, 0);
  const removed = removeMilestone(restored, "first");
  assert.deepEqual(milestoneLinks(removed, "elementIds").get("study"), ["Next"]);
  for (const key of ["tasks", "elements", "blocks", "focus"]) assert.deepEqual(removed[key], restored[key]);
});

test("recurrence creates no inferred links and removal preserves the occurrence and successor", () => {
  const state = sample();
  Object.assign(state.tasks[0], { deadline: draft.due, repeat: { frequency: "daily", until: "", calendar: false, weekdays: [] } });
  const next = toggle(state, "lecture");
  assert.equal(next.tasks.at(-1).previousId, "lecture");
  assert.deepEqual(milestoneProgress(next).rows[0].tasks.map(t => t.id), ["lecture"]);
  const removed = removeMilestone(next, "first");
  assert.deepEqual(removed.tasks, next.tasks);
  validateWorkspace(removed);
});

test("v1 planners round-trip with and without milestones, no migration writes or forced Focus journal", () => {
  for (const state of [planner(), sample(), setCompletion(sample(), "first", "2028-03-01")]) {
    delete state.focus;
    const raw = JSON.stringify(state);
    const file = exportFile(raw, "personal");
    assert.equal(JSON.stringify(importFile(file).data), raw);
    let writes = 0;
    const storage = { getItem: () => raw, setItem: () => writes++ };
    assert.deepEqual(load(storage).goal, state.goal);
    assert.equal(writes, 0);
  }
});

test("invalid milestones fail on load, save, targeted updates, export and import without writing", () => {
  for (const change of [
    (m, g) => g.milestones = null, (m, g) => g.milestones.push(m), (m, g) => g.milestones.push(null),
    m => m.id = " ", m => m.title = "", m => m.title = " X", m => m.title = "x".repeat(121),
    m => m.title = "a\nb", m => m.due = "2028-02-30", m => m.due = "2028-05-23",
    m => m.completedOn = null, m => m.completedOn = "2027-02-29", m => m.progress = 70,
    m => m.taskIds = ["study"], m => m.taskIds.push("lecture"), m => m.elementIds = ["lecture"],
    m => m.elementIds.push("study"), m => m.taskIds = "lecture", m => delete m.elementIds,
  ]) {
    const state = sample();
    change(state.goal.milestones[0], state.goal);
    const raw = JSON.stringify(state);
    let writes = 0;
    const storage = { getItem: () => raw, setItem: () => writes++ };
    assert.throws(() => load(storage), /milestone/i);
    assert.throws(() => save(state, storage), /milestone/i);
    assert.throws(() => updatePlanner(planner, storage), /milestone/i);
    assert.throws(() => exportFile(raw, "personal"), /milestone/i);
    assert.throws(() => importFile(JSON.stringify({ schema: "sophia.v1", version: 1, workspace: "personal", data: state })), /milestone/i);
    assert.equal(writes, 0);
  }
});
