import test from "node:test";
import assert from "node:assert/strict";
import { dailyFocusReview, weeklyFocusReview } from "../src/domain.js";

process.env.TZ = "America/Los_Angeles";
function session(id, end, actualSeconds, outcome) {
  const endedAt = new Date(end);
  return { id, taskId: "a", plannedMinutes: 25, actualSeconds, outcome,
    startedAt: new Date(endedAt - actualSeconds * 1000).toISOString(), endedAt: endedAt.toISOString() };
}
const sunday = session("s", "2026-07-06T06:59Z", 5, "completed");
const monday = session("m", "2026-07-06T07:01Z", 121, "deferred");

test("Local Sunday and Monday share a UTC date, including a session crossing midnight", () => {
  const state = { focus: { sessions: [sunday, monday] } };
  const before = weeklyFocusReview(state, new Date(sunday.endedAt));
  assert.equal(before.totalSeconds, 5);
  assert.equal(before.days[6].date, "2026-07-05");
  const after = weeklyFocusReview(state, new Date(monday.endedAt));
  assert.equal(after.totalSeconds, 121);
  assert.equal(after.days[0].date, "2026-07-06");
});

test("Seven local days reconcile with daily reviews without mutating the journal", () => {
  const state = { focus: {
    active: { id: "active", taskId: "a", plannedMinutes: 25, startedAt: monday.endedAt },
    sessions: [null, sunday, { ...monday, id: "s" }, monday, monday, { ...monday, id: "bad", actualSeconds: 2 },
      session("b", "2026-07-08T12:00Z", 3605, "completed"),
      session("c", "2026-07-13T06:59Z", 8, "abandoned")] } };
  const raw = JSON.stringify(state);
  const week = weeklyFocusReview(state, new Date(monday.endedAt));
  assert.deepEqual(week.days.map(d => d.totalSeconds), [121, 0, 3605, 0, 0, 0, 8]);
  assert.deepEqual(week.counts, { completed: 1, deferred: 1, abandoned: 1 });
  assert.equal(week.totalSeconds, 3734);
  for (const entry of week.days) {
    const daily = dailyFocusReview(state, new Date(entry.date + "T12:00"));
    assert.deepEqual(entry.counts, daily.counts);
    assert.equal(entry.totalSeconds, daily.totalSeconds);
  }
  for (const key of Object.keys(week.counts))
    assert.equal(week.days.reduce((sum, d) => sum + d.counts[key], 0), week.counts[key]);
  assert.equal(week.days.reduce((sum, d) => sum + d.totalSeconds, 0), week.totalSeconds);
  assert.equal(JSON.stringify(state), raw);
});
