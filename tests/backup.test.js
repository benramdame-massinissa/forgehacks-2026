import test from "node:test";
import assert from "node:assert/strict";
import { exportFile, importFile, validateWorkspace } from "../src/backup.js";
import { legacyDemo } from "./fixtures/legacy-demo.js";
import { startFocus, toggle } from "../src/domain.js";
import { saveGuide } from "../src/guide.js";
import { changeNote } from "../src/notes.js";
import { starterPlanner, replaceCurrent, personalKey, VerificationError } from "../src/storage.js";

const now = new Date("2028-02-28T08:30:00");
function sample() {
  const data = legacyDemo(now);
  data.tasks[1].repeat = { frequency: "daily", until: "", calendar: true, weekdays: [] };
  data.blocks[0].id = "original";
  data.notes[0].filingRevision = 1;
  return saveGuide(startFocus(toggle(data, "steps", now), "mix", now, "running"), now.getTime());
}

test("lossless v1 export of demo, legacy planner, active Focus, archives, guide and recurrence", () => {
  const legacy = starterPlanner();
  delete legacy.focus;
  for (const data of [legacy, starterPlanner(), legacyDemo(now), sample(), { tasks: [], elements: [], blocks: [] }]) {
    const raw = JSON.stringify(data);
    const file = exportFile(raw, "demo");
    assert.deepEqual(importFile(file), { version: 1, workspace: "demo", schema: "sophia.v1", data });
    assert.equal(JSON.stringify(importFile(file).data), raw);
  }
  assert.equal(sample().tasks[1].deadline, "2028-02-29");
  assert.equal(sample().tasks.at(-1).deadline, "2028-03-01");
});

test("reject malformed or unrecognized containers and unexpected fields at any level", () => {
  const file = JSON.parse(exportFile(JSON.stringify(sample()), "personal"));
  for (const json of ["{", "null", "[]", ...[{ schema: "sophia.v2" }, { version: "1" },
    { workspace: "other" }, { data: null }, { extra: true }].map(patch => JSON.stringify({ ...file, ...patch }))])
    assert.throws(() => importFile(json));
  for (const change of [s => s.apiKey = "unsupported", s => s.notes[0].extra = 1,
    s => s.tasks[1].repeat.token = 1, s => s.focus.active.extra = 1]) {
    const data = sample();
    change(data);
    assert.throws(() => exportFile(JSON.stringify(data), "personal"), /unsupported/);
  }
});

test("invalid types, duplicates, civil dates, links and history fail closed", () => {
  for (const change of [
    s => s.tasks = {}, s => s.elements = null, s => s.notes = null, s => s.blocks = "none",
    s => s.elements[0].group = "Inbox", s => s.elements[0].archived = 1,
    s => s.tasks[0].done = "true", s => s.tasks[0].duration = 5.2, s => s.tasks[0].priority = false,
    s => s.tasks[0].deadline = "2027-02-29", s => s.tasks[0].elementId = "missing",
    s => s.tasks[0].sourceRevision++, s => s.tasks[0].sourceNoteId = "missing",
    s => s.notes[0].createdAt++, s => s.notes[0].body = 4, s => s.notes[0].elementId = "missing",
    s => s.notes[0].updatedAt = "2028", s => s.tasks.push(s.tasks[0]), s => s.elements.push(s.elements[0]),
    s => s.notes.push(s.notes[0]), s => s.blocks[1].id = "original", s => s.blocks.push(s.blocks[1]),
    s => s.blocks[0].taskId = "missing", s => s.blocks[0].date = "2028-02-30",
    s => s.blocks[1].start = s.blocks[2].start, s => s.blocks[1].start = 1199,
    s => s.focus.active.taskId = "missing", s => s.focus.sessions[0].actualSeconds++,
    s => s.focus.sessions[0].outcome = "unknown", s => s.focus.active.startedAt = "2026-03-12",
    s => s.focus.active.id = s.focus.sessions[0].id, s => s.focus.sessions[0].taskId = "missing",
    s => s.goal.firstTaskId = "missing", s => s.goal.endDate = "2028-04-31",
    s => s.guide.done = [7], s => s.guide.index = -1, s => s.onboarding = true,
    s => s.tasks[1].repeat.frequency = "yearly", s => s.tasks[1].repeat.until = "2027-01-01",
    s => s.tasks.at(-1).previousId = "missing", s => s.tasks.at(-1).seriesId = "mix",
    s => s.tasks.push({ ...s.tasks.at(-1), id: "extra" }),
    s => Object.assign(s.tasks.at(-1), { done: true, previousId: s.tasks.at(-1).id }),
  ]) {
    const data = sample();
    change(data);
    assert.throws(() => validateWorkspace(data), Error, String(change));
  }
});

test("deleting a source note detaches approved tasks without deleting work", () => {
  const data = sample();
  const note = data.notes[0];
  const next = changeNote(data, note.elementId, note.id, note, null);
  assert.equal(next.tasks.length, data.tasks.length);
  assert.ok(next.tasks.every(t => t.sourceNoteId !== note.id));
  validateWorkspace(next);
});

test("one verified namespace write, stale bytes, quota failure and ignored writes", () => {
  const before = JSON.stringify(starterPlanner()), after = JSON.stringify(sample());
  let raw = before, writes = 0;
  const store = {
    getItem(key) { assert.equal(key, personalKey); return raw; },
    setItem(key, value) { assert.equal(key, personalKey); writes++; raw = value; },
  };
  assert.deepEqual(replaceCurrent(before, after, store), JSON.parse(after));
  assert.equal(writes, 1);
  assert.throws(() => replaceCurrent(before, after, store), /changed/);
  assert.equal(writes, 1);
  store.setItem = () => { throw Error("quota"); };
  assert.throws(() => replaceCurrent(after, before, store), /storage/);
  store.setItem = () => {};
  assert.throws(() => replaceCurrent(after, before, store), VerificationError);
  assert.equal(raw, after);
});
