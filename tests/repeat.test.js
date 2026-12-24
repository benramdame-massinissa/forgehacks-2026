import test from "node:test";
import assert from "node:assert/strict";
import { nextDate, toggle, elements, validate, startFocus, finishFocus } from "../src/domain.js";

const daily = { frequency: "daily", weekdays: [], until: "", calendar: true };
const weekly = { ...daily, frequency: "weekly", weekdays: [1, 3] };
const now = new Date("2026-07-14T08:00");
const seed = validate({ tasks: [], blocks: [], elements, focus: { active: null, sessions: [] } },
  { action: "Mix audio", duration: 30, elementId: "studio", priority: "high",
    slot: { date: "2026-07-14", start: 540 }, repeat: daily }, "a");
seed.tasks[0].sourceNoteId = "note";

test("local leap, year and both DST boundaries", () => {
  for (const [from, to] of [["2028-02-28", "2028-02-29"], ["2026-12-31", "2027-01-01"],
    ["2026-03-08", "2026-03-09"], ["2026-11-01", "2026-11-02"]])
    assert.equal(nextDate(from, daily), to);
});

test("weekly rotates through days up to inclusive end", () => {
  const rule = { ...weekly, until: "2026-07-20" };
  assert.equal(nextDate("2026-07-13", rule), "2026-07-15");
  assert.equal(nextDate("2026-07-15", rule), rule.until);
  assert.equal(nextDate(rule.until, rule), null);
  assert.throws(() => nextDate(rule.until, { ...rule, weekdays: [] }));
  assert.throws(() => nextDate(rule.until, { ...rule, until: "2026-07-19" }));
});

test("exactly one new identity, same metadata, untouched historical block", () => {
  const result = toggle(seed, "a", now);
  const [first, next] = result.tasks;
  assert.deepEqual(first, { ...seed.tasks[0], done: true });
  assert.deepEqual(next, { ...seed.tasks[0], previousId: "a", seriesId: "a",
    id: next.id, deadline: "2026-07-15" });
  assert.notEqual(next.id, first.id);
  assert.deepEqual(result.blocks, [...seed.blocks, { date: next.deadline, taskId: next.id, start: 540 }]);
  assert.equal(toggle(result, "a"), result);
});

test("late, multiple links, conflict and opt out never guess a slot", () => {
  const busy = { ...seed, tasks: [...seed.tasks, { id: "b", duration: 60 }],
    blocks: [...seed.blocks, { taskId: "b", date: "2026-07-15", start: 550 }] };
  for (const [state, at] of [[busy, now], [seed, new Date("2028-01-01T10:00")],
    [{ ...seed, blocks: [...seed.blocks, ...seed.blocks] }, now]]) {
    const result = toggle(state, "a", at);
    assert.equal(result.tasks.at(-1).deadline, "2026-07-15");
    assert.ok(result.tasks.at(-1).planWarning);
    assert.equal(result.blocks, state.blocks);
  }
  const manual = structuredClone(seed);
  manual.tasks[0].repeat.calendar = false;
  assert.equal(toggle(manual, "a", now).blocks.length, 1);
});

test("only Focus completion advances, journal stays linked to original", () => {
  const active = startFocus(seed, "a", now, "session");
  assert.throws(() => toggle(active, "a"));
  for (const outcome of ["deferred", "abandoned", "completed"]) {
    const result = finishFocus(active, "session", outcome, now);
    assert.equal(result.tasks.length, outcome === "completed" ? 2 : 1);
    assert.equal(result.focus.sessions[0].taskId, "a");
  }
});
