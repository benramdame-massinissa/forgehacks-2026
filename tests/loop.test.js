import test from "node:test";
import assert from "node:assert/strict";
import { propose, firstSlot } from "../src/proposal.js";
import { day, validate, move, toggle, progress } from "../src/domain.js";
import { save, load } from "../src/storage.js";

const now = new Date(2026, 11, 26, 7);
const empty = { tasks: [], blocks: [] };
const request = {
  raw: "Prepare class presentation 45 min",
  now: now.toISOString(),
  state: empty,
};
test("A1 proposal contract and earliest sufficient gap", async () => {
  const p = await propose(request);
  assert.deepEqual(p, {
    action: "Prepare class presentation",
    elementId: "study",
    duration: 45,
    slot: { date: day(now), start: 480 },
  });
  assert.equal(empty.tasks.length, 0);
  const state = validate(
    empty,
    { ...p, slot: { ...p.slot, start: 510 } },
    "one",
  );
  assert.equal((await propose({ ...request, state })).slot.start, 555);
  assert.equal(
    (await propose({ ...request, raw: "Read book 999 min" })).duration,
    180,
  );
});
test("A2–A4, A7 corrected values survive rescheduling, completion and reload", async () => {
  const p = await propose(request);
  const state = validate(
    empty,
    { ...p, elementId: "studio", action: "Draw logo", duration: 15 },
    "one",
  );
  const second = validate(
    state,
    { ...p, elementId: "studio", slot: { ...p.slot, start: 600 } },
    "two",
  );
  assert.throws(() => move(second, "one", 595), /free time/);
  const storage = {
    setItem(k, v) {
      this[k] = v;
    },
    getItem(k) {
      return this[k];
    },
  };
  save(toggle(move(second, "one", 585), "one"), storage);
  const restored = load(storage);
  assert.deepEqual(restored.blocks, [
    { taskId: "one", date: day(now), start: 585 },
    { taskId: "two", date: day(now), start: 600 },
  ]);
  assert.deepEqual(restored.tasks[0], {
    id: "one",
    done: true,
    elementId: "studio",
    action: "Draw logo",
    duration: 15,
  });
  assert.deepEqual(progress(restored, "studio"), [1, 2]);
  assert.deepEqual(progress(restored, "study"), [0, 0]);
});
test("A6 full days, manual choice and overlap rejection", async () => {
  let state = empty;
  const p = await propose(request);
  for (let i = 0; i < 2; i++) {
    for (let start = 480; start < 1200; start += 180)
      state = validate(
        state,
        { ...p, duration: 180, slot: { date: day(now, i), start } },
        String(start + i),
      );
    assert.deepEqual(
      firstSlot(state, 45, now),
      i ? null : { date: day(now, 1), start: 480 },
    );
  }
  assert.throws(() => validate(state, p, "three"), /free time/);
  assert.throws(
    () => validate(empty, { ...p, duration: 181 }, "four"),
    /minutes/,
  );
});
