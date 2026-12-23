import test from "node:test";
import assert from "node:assert/strict";
import { monthOf, shift } from "../src/calendar.js";

process.env.TZ = "America/New_York";

test("month navigation clamps leap days and crosses years", () => {
  assert.equal(shift("2024-01-31", "month", 1), "2024-02-29");
  assert.equal(shift("2025-03-31", "month", -1), "2025-02-28");
  assert.equal(shift("2025-12-31", "month", 1), "2026-01-31");
  assert.equal(shift("2026-01-01", "day", -1), "2025-12-31");
});

test("Monday grids span adjacent years and both DST transitions in local time", () => {
  for (const [date, first, last] of [
    ["2026-01-10", "2025-12-29", "2026-02-01"],
    ["2026-03-08", "2026-02-23", "2026-04-05"],
    ["2026-11-01", "2026-10-26", "2026-12-06"],
    ["2026-12-25", "2026-11-30", "2027-01-03"],
  ]) {
    const dates = monthOf({ blocks: [] }, date).map(e => e.date);
    assert.equal(dates[0], first);
    assert.equal(dates.at(-1), last);
    assert.equal(new Set(dates).size, dates.length);
    assert.equal(dates.length % 7, 0);
    assert.equal(shift(first, "week", 1), dates[7]);
  }
  assert.equal(shift("2026-03-07", "week", 1), "2026-03-14");
  assert.equal(shift("2026-11-01", "day", 1), "2026-11-02");
});
