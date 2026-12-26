import test from "node:test";
import assert from "node:assert/strict";
import { receiptName } from "../src/reminder-alerts.js";
import { remindersFor, respond } from "../src/reminders.js";
import { starterPlanner } from "../src/storage.js";

const at = Date.UTC(2028, 1, 28, 12);
const reminder = { id: "one", taskId: "lecture", mode: "fixed", at };
const planner = { ...starterPlanner(), reminders: [reminder] };
const names = (state, now) => remindersFor(state, now).filter(i => i.ready).map(receiptName);

test("receipt identity survives reload, status transitions and unrelated edits", () => {
  const legacy = ["sophia.v1.alert.one." + at];
  assert.deepEqual(names(planner, at - 1), []);
  assert.deepEqual(names(planner, at), legacy);
  const copy = JSON.parse(JSON.stringify(planner));
  copy.tasks[0].action = "Updated task";
  assert.deepEqual(names(copy, at + 60000), legacy);
  assert.deepEqual(names({ ...copy, reminders: [{ ...reminder, id: "two" }] }, at),
    ["sophia.v1.alert.two." + at]);
});

test("snooze creates a new due instant, acknowledgement and deletion remove eligibility", () => {
  const later = respond(planner, "one", "snooze", at + 321);
  const due = at + 600321;
  assert.deepEqual(names(later, due - 1), []);
  assert.deepEqual(names(later, due), ["sophia.v1.alert.one." + due]);
  for (const action of ["acknowledge", "delete"])
    assert.deepEqual(names(respond(later, "one", action, due), due + 60000), []);
});
