import test from "node:test";
import assert from "node:assert/strict";
import { generatePlan } from "../server.js";
import { approve, checkInput, checkPlan, context, offline, suggestSlots } from "../src/note-plan.js";

const note = { id: "n", updatedAt: 123, title: "Atlas", body: "- Sketch the bay\nSend proofs", elementId: "custom" };
const state = {
  notes: [note, { ...note, id: "other", body: "private" }],
  elements: [
    { id: "custom", name: "Coast", group: "Projects" },
    { id: "other", name: "Print", group: "Areas" },
    { id: "old", name: "Old", group: "Areas", archived: true },
  ],
  tasks: [], blocks: [], focus: ["legacy"], goal: "private",
};
const input = context(state, note);
const result = offline(input, "custom");
const first = result.actions[0];
const draft = { action: "Draw map", elementId: "other", duration: 35, deadline: "2030-10-10",
  priority: "low", slot: { date: "2030-10-05", start: 600 } };

test("mock provider receives only selected source and active catalog, strict schema without slots", async () => {
  const request = async (_, options) => {
    const body = JSON.parse(options.body);
    assert.deepEqual(JSON.parse(body.input), { note: { title: note.title, body: note.body },
      catalog: state.elements.slice(0, 2) });
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    const schema = body.text.format.schema.properties.actions;
    assert.equal(schema.maxItems, 5);
    assert.equal(schema.items.additionalProperties, false);
    assert.equal(schema.items.properties.slot, undefined);
    return Response.json({ status: "completed", output: [{ type: "message", status: "completed",
      role: "assistant", content: [{ type: "output_text", text: JSON.stringify(result) }] }] });
  };
  assert.deepEqual(await generatePlan(input, { request, env: { OPENAI_MODEL: "mock", OPENAI_API_KEY: "mock" } }), result);
  await assert.rejects(generatePlan(input, { env: {} }));
});

test("bounded inputs, no fabricated actions and no silent destination fallback", () => {
  for (const body of ["", "  ", "x".repeat(6001)])
    assert.throws(() => checkInput({ ...input, note: { title: "a", body } }));
  assert.deepEqual(offline({ note: { body: "Blue sky\n- [x] Send proofs" } }, "custom").actions, []);
  for (const change of [{ elementId: "old" }, { elementId: "unknown" }, { duration: 4 },
    { quote: "invented" }, { slot: {} }, { priority: "urgent" }, { deadline: "2030-02-31" }])
    assert.throws(() => checkPlan({ actions: [{ ...first, ...change }] }, input));
  assert.throws(() => checkPlan({ actions: Array(6).fill(first) }, input));
});

test("preview reserves distinct times in memory, approval adds one pair and preserves legacy data", () => {
  const now = new Date("2030-10-05T07:00");
  const actions = checkPlan(result, input);
  assert.deepEqual(suggestSlots(state, note, actions, now).map(d => d.slot.start), [480, 510]);
  assert.equal(state.tasks.length, 0);
  const next = approve(state, note, first.action, draft);
  assert.equal(next.tasks.length, 1);
  assert.equal(next.blocks.length, 1);
  assert.equal(next.tasks[0].deadline, draft.deadline);
  assert.equal(next.blocks[0].date, draft.slot.date);
  assert.equal(next.focus, state.focus);
  assert.equal(next.notes, state.notes);
  assert.throws(() => approve(next, note, first.action, draft), /Already/);
  assert.throws(() => approve(next, note, "Send proofs", draft), /free time/);
});

test("stale, missing, archived sources and archived targets block approval", () => {
  for (const notes of [[], [{ ...note, updatedAt: 124 }], [{ ...note, body: "changed" }]])
    assert.throws(() => approve({ ...state, notes }, note, first.action, draft), /Source/);
  for (const id of ["custom", "other"]) {
    const elements = state.elements.map(e => e.id === id ? { ...e, archived: true } : e);
    assert.throws(() => approve({ ...state, elements }, note, first.action, draft), /archived/);
  }
});
