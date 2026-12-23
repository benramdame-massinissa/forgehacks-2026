import test from "node:test";
import assert from "node:assert/strict";
import { changeNote, notesFor } from "../src/notes.js";
import { updateNotebook } from "../src/storage.js";
import { createElement, setArchived, updateElement } from "../src/domain.js";

const state = createElement({ elements: [], tasks: [{ id: "x", elementId: "e" }],
  blocks: [{ taskId: "x" }], goals: [{ id: "g" }], focus: { legacy: true } },
  "e", "Fieldwork", "Projects");
const draft = { title: " Guide ", body: "  # Map\n**Ocean** ==blue==  \n" };
const one = changeNote(state, "e", "a", null, draft, 1);
const two = changeNote(one, "e", "b", null, { ...draft, title: "Other" }, 2);

test("first notebook write preserves legacy planner fields exactly", () => {
  let raw = JSON.stringify(state);
  updateNotebook(s => changeNote(s, "e", "a", null, draft, 1),
    { getItem: () => raw, setItem: (_, value) => raw = value });
  assert.deepEqual(JSON.parse(raw), one);
  assert.deepEqual({ ...JSON.parse(raw), notes: undefined }, { ...state, notes: undefined });
  assert.equal(one.notes[0].body, draft.body);
});

test("notes follow stable custom owners across PARA groups and archives", () => {
  const moved = updateElement(two, "e", "Research", "Resources");
  const archived = setArchived(moved, "e", true);
  assert.deepEqual(notesFor(archived, archived.elements[0], "RESearch"), [...two.notes].reverse());
  assert.throws(() => changeNote(archived, "e", "c", null, draft));
  assert.throws(() => changeNote(archived, "e", "a", one.notes[0], null));
  const restored = updateElement(setArchived(archived, "e", false), "e", "Lab", "Areas");
  assert.deepEqual({ ...restored, elements: state.elements }, two);
  assert.equal(notesFor(restored, restored.elements[0], "ocean").length, 2);
  assert.deepEqual(notesFor(restored, restored.elements[0], "guide"), one.notes);
});

test("edit advances revision, rejects stale saves and deletes only one note", () => {
  const edit = changeNote(two, "e", "a", one.notes[0], { ...draft, title: "New" }, 1);
  assert.equal(edit.notes[0].updatedAt, 2);
  assert.equal(edit.notes[0].createdAt, 1);
  for (const value of [draft, null])
    assert.throws(() => changeNote(edit, "e", "a", one.notes[0], value), /changed/);
  assert.deepEqual(changeNote(edit, "e", "a", edit.notes[0], null).notes, two.notes.slice(1));
});

test("invalid owner, duplicate identity and empty input fail closed", () => {
  for (const invalid of [{ ...draft, title: " " }, { ...draft, body: "\n" }, {}, null])
    assert.throws(() => changeNote(state, "e", "a", null, invalid));
  assert.throws(() => changeNote(one, "e", "a", null, draft));
  assert.throws(() => changeNote(state, "x", "a", null, draft));
});
