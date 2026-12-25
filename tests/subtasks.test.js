import { test } from "node:test";
import assert from "node:assert/strict";
import { editTask, elements, finishFocus, schedule, snapshot, startFocus, toggle, validate } from "../src/domain.js";
import { archiveFamily, checkFamilies, progressLabel } from "../src/subtasks.js";
import { exportFile, importFile, validateWorkspace } from "../src/backup.js";
import { assignTags, changeTag } from "../src/tags.js";
import { searchIndex } from "../src/search.js";
import { approveDay, planDay } from "../src/day-plan.js";
import { candidates, confirmSlot, undoSlot } from "../src/replan.js";
import { changeSlot } from "../src/adjust.js";
import { load, save } from "../src/storage.js";

const date = "2028-02-28", now = new Date(date + "T07:00");
const daily = { frequency: "daily", weekdays: [], until: "", calendar: true };
const parent = { id: "p", duration: 45, done: false, deadline: date, elementId: "studio", action: "Research" };
const seed = { tasks: [parent], elements, blocks: [{ id: "keep", taskId: "p", date, start: 540 }],
  focus: { active: null, sessions: [] } };
const draft = { action: "Read", parentId: "p", duration: 30, deadline: date,
  elementId: "studio", slot: null, repeat: null };
const one = validate(seed, draft, "a");
const two = validate(one, { ...draft, action: "Write", priority: "high" }, "b");
const scheduled = validate(one, { ...draft, slot: { date, start: 600 } }, "b");
const patch = (state, id, fields) => ({ ...state,
  tasks: state.tasks.map(t => t.id === id ? { ...t, ...fields } : t) });

test("one level only, same identity after edits, no automatic parent completion", () => {
  for (const fields of [{ parentId: "a" }, { parentId: "unknown" }, { repeat: daily },
    { tagIds: [] }, { elementId: "study" }, { slot: { date, start: 540 } }])
    assert.throws(() => validate(one, { ...draft, ...fields }, "b"));
  const edited = editTask(two, "a", { ...draft, action: "Read twice", duration: 20 });
  assert.equal(edited.tasks[1].parentId, "p");
  assert.equal(edited.tasks[1].id, "a");
  assert.throws(() => editTask(one, "a", { ...draft, repeat: daily }));
  const partial = toggle(edited, "b");
  assert.throws(() => toggle(partial, "p"), /Finish all/);
  const ready = toggle(partial, "a");
  assert.equal(progressLabel(checkFamilies(ready).children.get("p")), "2 of 2 subtasks done");
  assert.equal(ready.tasks[0].done, false);
  const done = toggle(ready, "p");
  assert.throws(() => toggle(done, "a"));
  assert.throws(() => validate(done, draft, "c"));
  assert.deepEqual(toggle(done, "p"), ready);
});

test("PARA changes propagate, tags resolve from one source in task and calendar search", () => {
  const moved = editTask(scheduled, "p", { ...parent, elementId: "study", slot: seed.blocks[0] });
  assert.ok(moved.tasks.every(t => t.elementId === "study"));
  assert.throws(() => assignTags(moved, "tasks", "a", ["Extra"]));
  const tagged = assignTags(moved, "tasks", "p", ["Research group"]);
  const tag = tagged.tags[0].id;
  const renamed = changeTag(tagged, tag, "Cohort");
  const groups = searchIndex(renamed)("research", { tag, element: "study", status: "open" }).groups;
  assert.deepEqual(groups.map(g => g.count), [3, 2]);
  assert.match(groups[1].hits[1].meta, /Subtask of Research.*#Cohort/);
  assert.equal(searchIndex(changeTag(renamed, tag, null))("cohort").groups.length, 0);
  assert.deepEqual(renamed.tasks.slice(1), moved.tasks.slice(1));
});

test("plan leaves once, preserve existing reservations and reject stale parent, replay and collisions", () => {
  const { rows } = planDay(two, date, now);
  assert.deepEqual(rows.map(row => row.task.id), ["b", "a"]);
  assert.deepEqual(rows.map(row => row.slot.start), [480, 510]);
  assert.throws(() => confirmSlot(two, rows[0], { date, start: 550 }, now), /Conflicts/);
  assert.throws(() => approveDay(patch(two, "p", { action: "New" }), rows[0], rows, now), /changed/);
  assert.throws(() => confirmSlot(two, candidates(seed, now)[0], rows[0].slot, now), /changed/);
  const booked = approveDay(two, rows[0], rows, now);
  assert.throws(() => approveDay(booked, rows[0], rows, now));
  const all = approveDay(booked, rows[1], rows, now);
  assert.equal(planDay(all, date, now).rows.length, 0);
  assert.equal(all.blocks[0], seed.blocks[0]);
  const choice = candidates(all, now)[0];
  const moved = confirmSlot(all, choice, { date, start: 600 }, now);
  assert.equal(new Set(moved.blocks.map(b => b.taskId)).size, 3);
  assert.equal(moved.blocks.length, 3);
  const receipt = { ...choice, applied: moved.blocks[1] };
  assert.deepEqual(undoSlot(moved, receipt, now), all);
  assert.throws(() => undoSlot(archiveFamily(moved, "p", true), receipt, now));
});

test("Focus, recurrence and replay preserve child associations on the original occurrence", () => {
  const series = patch(scheduled, "p", { repeat: daily });
  const active = startFocus(series, "a", now, "read");
  assert.throws(() => archiveFamily(active, "p", true));
  assert.throws(() => toggle(active, "a"));
  const partial = finishFocus(active, "read", "completed", now);
  assert.equal(partial.tasks.length, 3);
  assert.throws(() => finishFocus(startFocus(partial, "p", now, "early"), "early", "completed", now));
  const ready = toggle(partial, "b");
  const running = startFocus(ready, "p", now, "finish");
  for (const outcome of ["deferred", "abandoned"])
    assert.equal(finishFocus(running, "finish", outcome, now).tasks, ready.tasks);
  const next = finishFocus(running, "finish", "completed", now);
  assert.throws(() => finishFocus(next, "finish", "completed", now));
  assert.equal(toggle(next, "p", now), next);
  assert.deepEqual(next.focus.sessions.map(s => s.taskId), ["a", "p"]);
  assert.deepEqual(next.tasks.slice(1, 3), ready.tasks.slice(1));
  assert.equal(next.tasks.length, 4);
  assert.equal(next.tasks[3].previousId, "p");
  assert.equal(next.tasks[3].deadline, "2028-02-29");
  assert.deepEqual(next.blocks.slice(0, 2), scheduled.blocks);
  assert.throws(() => editTask(next, "a", draft));
  assert.throws(() => changeSlot(next, schedule(next, date)[1], { date, start: 660, duration: 20 }));
  validateWorkspace(next);
});

test("archive is reversible across reload, protects history and keeps reservations busy", () => {
  const original = finishFocus(startFocus(scheduled, "b", now, "read"), "read", "deferred", now);
  const archived = archiveFamily(original, "p", true);
  assert.equal(candidates(archived, now).length, 0);
  assert.equal(snapshot(archived, now).next, null);
  assert.equal(schedule(archived, date).length, 2);
  assert.throws(() => startFocus(archived, "a"));
  assert.throws(() => toggle(archived, "b"));
  assert.throws(() => archiveFamily(archived, "p", true));
  assert.throws(() => archiveFamily(archived, "b", false));
  const backup = exportFile(JSON.stringify(archived), "personal");
  const restored = archiveFamily(importFile(backup).data, "p", false);
  assert.deepEqual(restored, original);
});

test("reject malformed links, cycles, nested children, duplicate blocks and unsupported data on import", () => {
  const file = JSON.parse(exportFile(JSON.stringify(scheduled), "demo"));
  for (const bad of [patch(scheduled, "p", { parentId: "b" }), patch(scheduled, "p", { done: true }),
    ...[{ parentId: null }, { parentId: "missing" }, { parentId: "a" }, { parentId: "b" },
      { elementId: "club" }, { tagIds: [] }, { repeat: daily }, { familyArchived: true },
      { previousId: "p" }, { done: "yes" }, { progress: 10 }].map(fields => patch(scheduled, "a", fields)),
    { ...scheduled, blocks: [...scheduled.blocks, { date, start: 700, taskId: "b" }] }]) {
    assert.throws(() => importFile(JSON.stringify({ ...file, data: bad })));
  }
});

test("old stores stay readable without a write, invalid local relationships never overwrite storage", () => {
  const legacy = { tasks: [parent], elements, blocks: [], custom: "retain" };
  const storage = { getItem: () => JSON.stringify(legacy), setItem: assert.fail };
  assert.deepEqual(load(storage), { ...legacy, focus: seed.focus });
  const bad = patch(one, "a", { parentId: "gone" });
  assert.throws(() => save(bad, storage), /parent/);
  assert.throws(() => load({ ...storage, getItem: () => JSON.stringify(bad) }), /parent/);
});

test("Todo can start an unscheduled parent without weakening scheduled capture", () => {
  const { parentId, ...proposal } = draft;
  assert.throws(() => validate(seed, proposal, "unscheduled"));
  const state = validate(seed, proposal, "unscheduled", { allowUnscheduled: true });
  const family = validate(state, { ...draft, parentId: "unscheduled" }, "child");
  assert.equal(family.blocks, seed.blocks);
  assert.deepEqual(planDay(family, date, now).rows.map(r => r.task.id), ["child"]);
  assert.throws(() => editTask(family, "child", { ...draft, parentId: "p" }), /link/);
  assert.throws(() => editTask(family, "unscheduled", { ...proposal, slot: { date, start: 480 } }));
});
