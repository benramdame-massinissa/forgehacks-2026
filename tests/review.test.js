import test from "node:test";
import assert from "node:assert/strict";
import { dailyFocusReview, focusDuration } from "../src/domain.js";
import { load } from "../src/storage.js";

process.env.TZ = "America/Los_Angeles";
const now = new Date("2026-07-01T10:00:00Z");
function entry(id, time, actualSeconds, outcome = "completed") {
  const end = new Date("2026-07-01T" + time + ":00Z");
  return { id, taskId: id, plannedMinutes: 25, outcome, actualSeconds,
    startedAt: new Date(end - actualSeconds * 1000).toISOString(), endedAt: end.toISOString() };
}
const today = entry("a", "07:01", 1500);
const yesterday = entry("old", "06:59", 6);
const mixed = [today, entry("c", "09:00", 7, "abandoned"), entry("b", "09:00", 3900, "deferred")];
const state = sessions => ({ elements: [], tasks: [{ id: "a", action: "Renamed" }],
  focus: { active: { id: "active", taskId: "a", startedAt: now.toISOString(), plannedMinutes: 25 }, sessions } });

test("R1 local 23:59 and 00:01 share a UTC day; only end time matters", () => {
  const { rows } = dailyFocusReview(state([yesterday, today]), now);
  assert.deepEqual(rows.map(r => r.time), ["00:01"]);
});
test("R2 newest first, ID ties, current titles and exact durations", () => {
  const { rows } = dailyFocusReview(state(mixed), now);
  assert.deepEqual(rows.map(r => [r.id, r.title, r.outcome, focusDuration(r.actualSeconds), r.time]), [
    ["b", "Task unavailable", "deferred", "1h 05m", "02:00"],
    ["c", "Task unavailable", "abandoned", "7s", "02:00"],
    ["a", "Renamed", "completed", "25m", "00:01"],
  ]);
});
test("R3 totals use exact seconds and exclude active and prior days", () => {
  const review = dailyFocusReview(state([...mixed, yesterday]), now);
  assert.deepEqual(review.counts, { completed: 1, deferred: 1, abandoned: 1 });
  assert.equal(review.totalSeconds, 5407);
  assert.equal(focusDuration(review.totalSeconds), "1h 30m 7s");
});
test("R4 malformed records do not hide valid neighbors or inflate totals", () => {
  const bad = [null, {}, { ...today, endedAt: "invalid" }, ...[-1, NaN, 1.5, "2", Infinity]
    .map(actualSeconds => ({ ...today, actualSeconds }))];
  for (const input of [{}, state([]), state(bad), state("broken")])
    assert.deepEqual(dailyFocusReview(input, now).rows, []);
  assert.equal(dailyFocusReview(state([...bad, today, today]), now).totalSeconds, 1500);
});
test("R5 load and repeated review preserve journal bytes without saves", () => {
  for (const input of [state(mixed), { elements: [], tasks: [] }]) {
    const raw = JSON.stringify(input);
    const loaded = load({ getItem: () => raw, setItem: () => assert.fail("unexpected save") });
    const before = JSON.stringify(loaded);
    assert.deepEqual(dailyFocusReview(loaded, now), dailyFocusReview(loaded, now));
    assert.equal(JSON.stringify(loaded), before);
  }
});
