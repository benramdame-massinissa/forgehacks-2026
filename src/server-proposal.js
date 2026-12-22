import { elements, durationOK, day, clock, schedule } from "./domain.js";
import { firstSlot } from "./proposal.js";

export function exact(value, fields) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((key) => Object.hasOwn(value, key));
}

export function checkedDraft(value) {
  if (!exact(value, ["elementId", "action", "duration"]) ||
      !elements.some((e) => e.id === value.elementId) ||
      !durationOK(value.duration) ||
      typeof value.action !== "string" || !value.action.trim() ||
      value.action.length > 250 || /[\x00-\x1f\x7f]/.test(value.action))
    throw Error("Invalid proposal");
  return { ...value, action: value.action.trim() };
}

export async function propose({ raw, state, now }) {
  const local = new Date(now);
  // Preserve wall time even when the server runs in another time zone.
  const time = day(local) + "T" + clock(local.getHours() * 60 + local.getMinutes());
  const busy = [0, 1].flatMap((offset) =>
    schedule(state, day(local, offset)).map(({ date, start, task }) =>
      ({ date, start, duration: task.duration })),
  );
  const response = await fetch("/api/propose", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ raw, time, busy }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error("Provider unavailable");
  const result = await response.json();
  if (!exact(result, ["elementId", "action", "duration", "slot"]))
    throw Error("Invalid response");
  const { slot, ...fields } = result;
  const draft = checkedDraft(fields);
  const expected = firstSlot(state, draft.duration, local);
  if (!expected || !exact(slot, ["date", "start"]) ||
      slot.date !== expected.date || slot.start !== expected.start)
    throw Error("No matching slot");
  return { ...draft, slot };
}
