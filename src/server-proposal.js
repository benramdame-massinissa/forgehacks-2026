import { activeGroups, captureElements, durationOK, day, clock, schedule } from "./domain.js";
import { firstSlot, propose as offline } from "./proposal.js";

export function exact(value, fields) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((key) => Object.hasOwn(value, key));
}

export function checkedCatalog(entries) {
  const ids = new Set();
  if (!Array.isArray(entries) || !entries.length || entries.length > 100)
    throw Error("Invalid catalog size");
  for (const e of entries) {
    if (!exact(e, ["id", "name", "group"]) || !activeGroups.includes(e.group) ||
        typeof e.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(e.id) || ids.has(e.id) ||
        typeof e.name !== "string" || !e.name || e.name !== e.name.trim() ||
        e.name.length > 80 || /[\x00-\x1f\x7f]/.test(e.name))
      throw Error("Invalid catalog entry");
    ids.add(e.id);
  }
  return entries;
}

export function checkedDraft(value, catalog) {
  if (!exact(value, ["elementId", "action", "duration"]) ||
      !catalog.some((e) => e.id === value.elementId) ||
      !durationOK(value.duration) ||
      typeof value.action !== "string" || !value.action.trim() ||
      value.action.length > 250 || /[\x00-\x1f\x7f]/.test(value.action))
    throw Error("Invalid proposal");
  return { ...value, action: value.action.trim() };
}

class ProposalFailure extends Error {
  constructor(reasons) {
    super(reasons.join(", "));
    this.reasons = reasons;
  }
}

export async function propose({ raw, state, now }) {
  const catalog = checkedCatalog(captureElements(state).map(({ id, name, group }) => ({ id, name, group })));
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
    body: JSON.stringify({ raw, time, busy, catalog }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const reason = response.headers.get("X-Proposal-Reason");
    throw new ProposalFailure([reason === "ai-unconfigured" ? reason : "provider-failed"]);
  }
  const result = await response.json();
  if (!exact(result, ["elementId", "action", "duration", "slot"]))
    throw Error("Invalid response");
  const { slot, ...fields } = result;
  const draft = checkedDraft(fields, catalog);
  const expected = firstSlot(state, draft.duration, local);
  if (!expected && slot === null) throw new ProposalFailure(["no-slot"]);
  if (!expected || !exact(slot, ["date", "start"]) ||
      slot.date !== expected.date || slot.start !== expected.start)
    throw Error("No matching slot");
  return { ...draft, slot };
}

// Without a usable duration, only report a full calendar if even the minimum fails.
export async function prepareReview(mode, input) {
  if (!captureElements(input.state).length) return { draft: null, reasons: ["empty"] };
  if (mode === "manual") return { draft: null, reasons: [] };
  try {
    const draft = await (mode === "offline" ? offline : propose)(input);
    return draft.slot ? { draft, reasons: [] } : { draft: null, reasons: ["no-slot"] };
  } catch (error) {
    const reasons = error instanceof ProposalFailure ? error.reasons : ["provider-failed"];
    if (!reasons.includes("no-slot") && !firstSlot(input.state, 5, new Date(input.now)))
      reasons.push("no-slot");
    return { draft: null, reasons };
  }
}
