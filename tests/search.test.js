import { test } from "node:test";
import assert from "node:assert/strict";
import { legacyDemo } from "./fixtures/legacy-demo.js";
import { searchIndex, limit } from "../src/search.js";

const sample = () => legacyDemo(new Date("2028-02-28T12:00:00"));
const empty = { elements: [], tasks: [], blocks: [] };
const lookup = (state, query) => searchIndex(state)(query);
const hits = (state, query) => lookup(state, query).groups.flatMap(g => g.hits);

test("blank input, empty workspace, no matches and legacy missing notes are distinct", () => {
  assert.deepEqual(lookup(empty, "test"), { groups: [], empty: true });
  assert.deepEqual(lookup(sample(), "  \n"), { groups: [], empty: false });
  assert.deepEqual(lookup(sample(), "volleyball"), { groups: [], empty: false });
  assert.equal(hits({ ...sample(), notes: undefined }, "concert").length, 1);
});

test("saved records only, in type order, with stable references and no planner edits", () => {
  const state = sample(), before = structuredClone(state);
  const groups = lookup(state, "  CamPus  ").groups;
  assert.deepEqual(groups.map(g => g.type), ["tasks", "notes", "para", "calendar"]);
  assert.deepEqual(groups.map(g => g.count), [3, 2, 1, 3]);
  assert.equal(groups[0].hits[0].row, state.tasks[0]);
  assert.equal(groups[3].hits[0].row, state.blocks[0]);
  assert.deepEqual(state, before);
});

test("exact, prefix, substring, then context, stable ties and an independent cap per group", () => {
  const state = sample();
  state.tasks = ["One", "The map", "Map it", "Map it", "Two", "Three", "Map"].map((action, i) =>
    ({ ...state.tasks[0], action, id: String(i) }));
  state.blocks = [];
  const [tasks, notes] = lookup(state, "map").groups;
  assert.equal(tasks.count, 7);
  assert.equal(tasks.hits.length, limit);
  assert.deepEqual(tasks.hits.map(t => t.row.id), ["6", "2", "3", "1", "0"]);
  assert.equal(notes.type, "notes");
  assert.ok(notes.hits.length > 0);
});

test("note text uses literal matching, normalized accents and whitespace, with context", () => {
  const state = sample();
  state.notes[0].body = "Long line ".repeat(200) + "Cafe\u0301\n  [a+b].*? <tag> 🎙";
  const [note] = hits(state, "CAFÉ [a+b].*? <tag> 🎙");
  assert.ok(note.snippet.includes("Café [a+b].*? <tag> 🎙"));
  assert.ok(note.snippet.length < 125);
  assert.deepEqual(hits(state, "Café ab"), []);
});

test("archive status follows both legacy and modern owners across all four types", () => {
  for (const flags of [{ archived: true }, { group: "Archives" }]) {
    const state = sample();
    Object.assign(state.elements[0], flags);
    const groups = lookup(state, "archived").groups;
    assert.equal(groups.length, 4);
    for (const group of groups) assert.ok(group.hits.every(h => h.meta.includes("Archived")));
  }
});

test("lookup by exact local slot skips orphan blocks and notes", () => {
  const state = sample();
  const slot = hits(state, "2028-02-28 10:00").find(h => h.type === "calendar");
  assert.equal(slot.row.taskId, "steps");
  state.tasks = [];
  state.elements = [];
  assert.deepEqual(hits(state, "library"), []);
});
