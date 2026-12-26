import test from "node:test";
import assert from "node:assert/strict";
import { assignTags, changeTag, tagIndex, tagNames } from "../src/tags.js";
import { setArchived, toggle } from "../src/domain.js";
import { legacyDemo } from "./fixtures/legacy-demo.js";
import { exportFile, importFile, validateWorkspace } from "../src/backup.js";
import { starterPlanner, load } from "../src/storage.js";
import { searchIndex } from "../src/search.js";
import { approved } from "../src/note-plan.js";

const now = new Date("2028-02-28T07:00:00");
const sample = () => legacyDemo(now);
const names = (state, item) => tagNames(tagIndex(state), item);

test("legacy planners load without writes and round-trip with and without tags", () => {
  const legacy = starterPlanner();
  delete legacy.focus;
  const before = JSON.stringify(legacy);
  const state = load({ getItem: () => before, setItem: assert.fail });
  assert.equal(state.tags, undefined);
  for (const data of [legacy, assignTags(legacy, "tasks", "lecture", ["Résumé"]), sample()]) {
    const raw = JSON.stringify(data);
    assert.equal(JSON.stringify(importFile(exportFile(raw, "demo")).data), raw);
  }
  assert.equal(JSON.stringify(legacy), before);
});

test("normalized assignments reuse IDs across types, preserve first spelling and reject collisions", () => {
  const initial = sample();
  const next = assignTags(initial, "tasks", "steps", ["FIELDWORK", " Café\t club ", "CAFE\u0301 CLUB"]);
  const state = assignTags(next, "notes", "brief-atlas", ["café club"]);
  assert.deepEqual(names(state, state.tasks[1]), ["Fieldwork", "Café club"]);
  assert.equal(state.tasks[1].tagIds[1], state.notes[0].tagIds[0]);
  assert.deepEqual(assignTags(state, "notes", "brief-atlas", ["Café club", "café club"]), state);
  assert.throws(() => changeTag(state, "mixing", " CAFÉ    club "), /already/);
  for (const value of [" ", "x".repeat(81), "\x00"])
    assert.throws(() => assignTags(state, "tasks", "steps", [value]));
  assert.throws(() => assignTags(state, "tasks", "missing", ["new"]));
  assert.throws(() => changeTag(state, "missing", null));
  assert.deepEqual(initial, sample());
});

test("archive, restore, rename and removal preserve records, PARA, history and source revisions", () => {
  const tagged = assignTags(sample(), "notes", "brief-atlas", ["Fieldwork", "Mixing"]);
  const archived = setArchived(tagged, "atlas", true);
  assert.throws(() => assignTags(archived, "notes", "brief-atlas", []));
  assert.throws(() => assignTags(archived, "tasks", "steps", []));
  const renamed = changeTag(archived, "fieldwork", "On site");
  assert.equal(renamed.tasks, tagged.tasks);
  assert.equal(renamed.notes, tagged.notes);
  const hits = searchIndex(renamed)("#on site", { element: "atlas" }).groups;
  assert.deepEqual(hits.map(g => g.count), [2, 1, 2]);
  assert.ok(hits.every(g => g.hits.every(h => h.meta.includes("Archived"))));
  const next = setArchived(changeTag(renamed, "fieldwork", null), "atlas", false);
  assert.deepEqual(names(next, next.notes[0]), ["Mixing"]);
  assert.ok(approved(next, next.notes[0], next.tasks[0].action));
  assert.deepEqual(next.blocks, tagged.blocks);
  assert.deepEqual(next.focus, tagged.focus);
  for (const type of ["tasks", "notes"]) {
    const untag = ({ tagIds, ...item }) => item;
    assert.deepEqual(next[type].map(untag), tagged[type].map(untag));
  }
  validateWorkspace(next);
});

test("invalid tag catalogs or links fail before export, import or migration", () => {
  for (const mutate of [
    s => s.tags = null, s => s.tags.push(null), s => s.tags[0].id = "a b",
    s => s.tags[0].id = 5, s => s.tags[0].id = "mixing", s => s.tags[0].name = " MIXING ",
    s => s.tags[0].name = "mIxIng", s => s.tags[0].name = "", s => s.tags[0].name = 7,
    s => s.tags[0].extra = "unsupported", s => delete s.tags,
    s => s.tasks[1].tagIds = ["mixing", "mixing"], s => s.notes[0].tagIds = ["missing"],
    s => s.tasks[1].tagIds = ["missing"], s => s.notes[3].tagIds = [null],
    s => s.notes[0].tagIds = ["mixing", "mixing"], s => s.tasks[0].tagIds = "mixing",
  ]) {
    const state = sample();
    mutate(state);
    const raw = JSON.stringify(state);
    assert.throws(() => exportFile(raw, "personal"), /tag/i);
    assert.throws(() => importFile(JSON.stringify({ schema: "sophia.v1", version: 1,
      workspace: "personal", data: state })), /tag/i);
    assert.throws(() => load({ getItem: () => raw, setItem: assert.fail }), /tag/i);
  }
});

test("recurring successors inherit links and can be retagged independently", () => {
  const state = sample();
  state.tasks[1].repeat = { frequency: "daily", until: "", calendar: true, weekdays: [] };
  const advanced = toggle(state, "steps", now);
  const next = advanced.tasks.at(-1);
  assert.deepEqual(names(advanced, next), ["Fieldwork"]);
  const changed = assignTags(advanced, "tasks", next.id, ["Mixing"]);
  assert.deepEqual(names(changed, changed.tasks[1]), ["Fieldwork"]);
  assert.throws(() => assignTags(changed, "tasks", "steps", ["Mixing"]));
  validateWorkspace(changed);
});

test("all five filters intersect before counting or ranking, Calendar inherits task criteria", () => {
  const state = sample(), before = structuredClone(state);
  const search = searchIndex(state);
  const filters = { tag: "fieldwork", status: "open", deadline: "future", priority: "high", element: "atlas" };
  const results = (choices, query = "") =>
    search(query, choices, 5, "2028-02-28").groups.map(g => [g.type, g.count]);
  assert.deepEqual(results(filters), [["tasks", 1], ["calendar", 1]]);
  assert.deepEqual(results({ ...filters, deadline: "2028-02-29" }, "LIBRARY"), results(filters));
  for (const patch of [{ tag: "mixing" }, { element: "radio" }, { status: "done" },
    { deadline: "today" }, { priority: "low" }, { deadline: "none" }])
    assert.deepEqual(results({ ...filters, ...patch }), []);
  assert.deepEqual(results({ tag: "fieldwork" }), [["tasks", 2], ["notes", 1], ["calendar", 2]]);
  assert.deepEqual(results({ element: "field" }), [["notes", 1], ["para", 1]]);
  assert.deepEqual(results({ deadline: "today" }), [["tasks", 1], ["calendar", 1]]);
  assert.deepEqual(results({ deadline: "overdue" }), []);
  assert.deepEqual(state, before);
});

test("overdue excludes completed tasks and unscheduled work still matches by deadline", () => {
  const state = sample();
  const search = searchIndex(state);
  const { groups } = search("", { deadline: "overdue" }, Infinity, "2028-03-10");
  assert.deepEqual(groups.map(g => [g.count, g.hits.length]), [[7, 7], [5, 5]]);
  const empty = starterPlanner();
  assert.equal(searchIndex(empty)("", { priority: "none", deadline: "none" }).groups[0].count, 2);
});
