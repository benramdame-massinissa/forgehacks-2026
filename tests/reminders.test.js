import test from "node:test";
import assert from "node:assert/strict";
import { exportFile, importFile } from "../src/backup.js";
import { toggle } from "../src/domain.js";
import { checkReminders, localTime, occurrence, reconcileReminders, remindersFor, respond, targets } from "../src/reminders.js";
import { load, save, starterPlanner, updatePlanner } from "../src/storage.js";

process.env.TZ = "America/New_York";
const reminder = { id: "one", taskId: "lecture", mode: "start", offset: 15 };
function sample(r = reminder) {
  const state = starterPlanner();
  state.tasks[0].deadline = state.blocks[0].date = "2028-03-12";
  state.reminders = [r];
  return state;
}
const when = state => new Date(remindersFor(state)[0].due).toISOString();
const memory = raw => ({ getItem: () => raw, setItem: (_, value) => { raw = value; } });

test("fixed instants reject clock gaps, use first fold and survive time zone changes", () => {
  assert.throws(() => localTime("2028-03-12T02:05"));
  assert.throws(() => localTime("2027-02-29T01:00"));
  assert.throws(() => localTime("2028-12-31T24:00"));
  const at = localTime("2028-11-05T01:30");
  const state = sample({ id: "one", taskId: "lecture", mode: "fixed", at });
  try {
    process.env.TZ = "Asia/Tokyo";
    assert.equal(when(state), "2028-11-05T05:30:00.000Z");
    assert.equal(when(sample()), "2028-03-11T23:45:00.000Z");
  } finally { process.env.TZ = "America/New_York"; }
});

test("elapsed offsets cross DST, year and leap day boundaries and follow replan", () => {
  const state = sample({ ...reminder, offset: 600 });
  assert.equal(when(state), "2028-03-12T03:00:00.000Z");
  state.blocks[0].start = 660;
  assert.equal(when(state), "2028-03-12T05:00:00.000Z");
  state.reminders[0].mode = "deadline";
  state.tasks[0].deadline = "2028-03-01";
  state.reminders[0].offset = 1440;
  assert.equal(when(state), "2028-02-29T14:00:00.000Z");
  state.tasks[0].deadline = "2029-01-01";
  assert.equal(when(state), "2028-12-31T14:00:00.000Z");
});

test("due transitions, explicit snooze and acknowledge cannot apply twice", () => {
  const state = sample(), target = targets(state).get("lecture");
  const { due } = occurrence(reminder, target);
  assert.throws(() => respond(state, "one", "snooze", due - 1));
  assert.equal(occurrence(reminder, target, due).status, "Due now");
  assert.equal(occurrence(reminder, target, due + 60000).status, "Overdue");
  const next = respond(state, "one", "snooze", due);
  assert.throws(() => respond(next, "one", "snooze", due + 1));
  next.blocks[0].start = 660;
  assert.equal(remindersFor(next, due)[0].due, due + 600000);
  const ack = respond(next, "one", "acknowledge", due + 600000);
  assert.throws(() => respond(ack, "one", "acknowledge", due + 600001));
  assert.equal(remindersFor(ack)[0].status, "Acknowledged");
  assert.equal(ack.tasks[0].done, false);
  assert.deepEqual(respond(ack, "one", "delete").reminders, []);
  for (const s of [state, next, ack]) assert.deepEqual(importFile(exportFile(JSON.stringify(s), "personal")).data, s);
});

test("strict discriminated fields and links fail closed before writes or import", () => {
  for (const reminders of [
    null, {}, [null], [reminder, reminder], [reminder, { ...reminder, id: "two" }],
    [reminder, { ...reminder, taskId: "sport" }],
    ...[{ id: [] }, { id: "" }, { taskId: "gone" }, { mode: "anything" }, { offset: 10081 },
      { offset: 1.1 }, { offset: "5" }, { offset: -1 }, { enabled: true }, { at: 0 },
      { acknowledgedAt: 0, snoozedUntil: 5 }, { acknowledgedAt: false }, { snoozedUntil: null },
      { snoozedUntil: 1e17 }].map(patch => [{ ...reminder, ...patch }]),
    [{ id: "one", taskId: "lecture", mode: "fixed", at: 42 }],
  ]) {
    const data = { ...sample(), reminders };
    const storage = memory(JSON.stringify(data));
    assert.throws(() => load(storage), /reminder/i);
    assert.throws(() => save(data, storage), /reminder/i);
    assert.throws(() => exportFile(JSON.stringify(data), "personal"), /reminder/i);
    assert.throws(() => importFile(JSON.stringify({ schema: "sophia.v1", version: 1, workspace: "demo", data })), /reminder/i);
    assert.equal(storage.getItem(), JSON.stringify(data));
  }
});

test("inactive, deleted and ambiguous targets and missing anchors cannot fire", () => {
  for (const change of [
    s => s.tasks.shift(), s => s.blocks.shift(), s => s.blocks.push(s.blocks[0]),
    s => s.tasks.push(s.tasks[0]), s => { s.tasks[0].done = true; },
    s => { s.elements[1].archived = true; }, s => { s.elements[1].group = "Archives"; },
  ]) {
    const before = sample(), next = structuredClone(before);
    next.reminders = before.reminders;
    change(next);
    assert.throws(() => checkReminders(next));
    assert.deepEqual(reconcileReminders(before, next).reminders, []);
  }
  const state = sample({ ...reminder, mode: "deadline" });
  delete state.tasks[0].deadline;
  assert.throws(() => checkReminders(state));
});

test("legacy planners stay lazy, recurring successors and historical blocks never inherit alerts", () => {
  const data = starterPlanner();
  delete data.focus;
  const storage = memory(JSON.stringify(data));
  load(storage);
  assert.equal(storage.getItem(), JSON.stringify(data));
  const state = sample();
  state.tasks[0].repeat = { frequency: "daily", weekdays: [], until: "", calendar: true };
  save(state, storage);
  const next = updatePlanner(s => toggle(s, "lecture", new Date("2028-03-11T12:00Z")), storage);
  assert.equal(next.tasks.length, 3);
  assert.equal(next.blocks.length, 3);
  assert.deepEqual(next.reminders, []);
  assert.equal(targets(next).has("lecture"), false);
  assert.equal(targets(next).has(next.tasks[2].id), true);
});
