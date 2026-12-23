import test from "node:test";
import assert from "node:assert/strict";
import { generateFiling } from "../server.js";
import { destinations, localFiling, moveNote } from "../src/filing.js";
import { approved } from "../src/note-plan.js";

const source = { id: "s", name: "Classes", group: "Areas" };
const target = { id: "t", name: "Coastal atlas", group: "Projects" };
const note = { id: "n", elementId: "s", title: "Coastal survey", body: "Draft map", createdAt: 1, updatedAt: 3 };
const state = { elements: [source, target], notes: [note],
  tasks: [{ sourceNoteId: "n", sourceRevision: 3, sourceAction: "draft map" }],
  blocks: [{}], focus: { history: [{}] } };
const input = destinations(state, note);

test("Filing and undo keep content revision, links, history and replay protection", () => {
  const moved = moveNote(state, note, target);
  assert.deepEqual(moved, { ...state, notes: [{ ...note, elementId: "t", filingRevision: 1 }] });
  assert.ok(approved(moved, moved.notes[0], note.body));
  assert.throws(() => moveNote(moved, note, target));
  const undone = moveNote(moved, moved.notes[0], source);
  assert.throws(() => moveNote(undone, note, target));
  assert.equal(undone.notes[0].elementId, "s");
  assert.throws(() => moveNote({ ...moved, elements: [{ ...source, archived: true }, target] }, moved.notes[0], source));
  assert.throws(() => moveNote({ ...moved, notes: [{ ...moved.notes[0], updatedAt: 4 }] }, moved.notes[0], source));
});

test("Reject stale, missing, ambiguous, archived and identical endpoints", () => {
  for (const elements of [[source], [target], [source, target, target],
    [{ ...source, archived: true }, target], [source, { ...target, archived: true }],
    [source, { ...target, name: "Other" }]])
    assert.throws(() => moveNote({ ...state, elements }, note, target));
  for (const notes of [[], [note, note], [{ ...note, body: "Edited" }]])
    assert.throws(() => moveNote({ ...state, notes }, note, target));
  assert.throws(() => moveNote(state, note, source));
  assert.equal(localFiling(destinations({ ...state, elements: [source] }, note)), null);
  assert.match(localFiling(input).reason, /coastal/);
});

test("Strict provider contract exposes only selected content and candidates", async () => {
  const valid = { elementId: "t", reason: "The coastal survey feeds the atlas." };
  let reply = valid;
  const options = { env: { OPENAI_API_KEY: "mock", OPENAI_MODEL: "mock" },
    request: async (_, init) => {
      const body = JSON.parse(init.body);
      assert.deepEqual(JSON.parse(body.input), { note: { title: note.title, body: note.body }, catalog: [target] });
      assert.deepEqual(body.text.format.schema.properties.elementId.enum, ["t"]);
      assert.equal(body.store, false);
      return Response.json({ status: "completed", output: [{ type: "message", status: "completed",
        role: "assistant", content: [{ type: "output_text", text: JSON.stringify(reply) }] }] });
    } };
  assert.deepEqual(await generateFiling(input, options), valid);
  for (reply of [{ ...valid, extra: true }, { ...valid, elementId: "s" }, { ...valid, reason: "" }])
    await assert.rejects(generateFiling(input, options), /Invalid filing/);
  await assert.rejects(generateFiling({ ...input, tasks: [] }, options));
});
