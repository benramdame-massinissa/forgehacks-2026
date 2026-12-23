import { context } from "./note-plan.js";
import { exact } from "./server-proposal.js";

export function destinations(state, note) {
  const input = context(state, note);
  const ids = state.elements.map(e => e.id);
  if (new Set(ids).size !== ids.length) throw Error("Duplicate notebook IDs. Check your planner.");
  input.catalog = input.catalog.filter(e => e.id !== note.elementId);
  return input;
}

export function moveNote(state, note, target) {
  const { catalog } = destinations(state, note);
  if (!target || !catalog.some(e => e.id === target.id && e.name === target.name && e.group === target.group))
    throw Error("Destination changed or unavailable. Reopen the notebook.");
  // updatedAt identifies the content revision for already approved actions.
  const moved = { ...note, elementId: target.id, filingRevision: (note.filingRevision ?? 0) + 1 };
  return { ...state, notes: state.notes.map(n => n.id === note.id ? moved : n) };
}

export function checkFiling(result, catalog) {
  if (!exact(result, ["elementId", "reason"]) || !catalog.some(e => e.id === result.elementId) ||
      typeof result.reason !== "string" || result.reason.trim().length < 10 ||
      result.reason.length > 240 || /[\x00-\x1f\x7f]/.test(result.reason))
    throw Error("Invalid filing suggestion.");
  return result;
}

const cues = {
  Projects: /\b(draft|submit|launch|deadline|build|finish|deliver|thesis)\b/i,
  Areas: /\b(weekly|routine|practice|daily|ongoing|semester|classes)\b/i,
  Resources: /\b(sources?|references?|reading|articles?|links?|bibliography|books?)\b/i,
};

const purpose = {
  Projects: "Work toward a specific outcome.",
  Areas: "Track an ongoing responsibility.",
  Resources: "Keep material for future reference.",
};

export function localFiling({ note, catalog }) {
  const text = note.title + " " + note.body;
  const tokens = value => value.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
  const words = new Set(tokens(text));
  const ranked = catalog.map(e => {
    const matches = [...new Set(tokens(e.name))].filter(w => words.has(w) && !["the", "and", "for"].includes(w));
    const cue = text.match(cues[e.group])?.[0];
    const reason = text.toLowerCase().includes(e.name.toLowerCase()) ?
      "This note mentions “" + e.name + "” by name." :
      matches.length ? "The note and notebook name share “" + matches.join("”, “") + "”." :
      cue ? "“" + cue + "” suggests " + e.group + "." : "No strong match. Consider this option.";
    return { elementId: e.id, score: matches.length * 2 + Number(Boolean(cue)),
      reason: reason + " " + purpose[e.group] };
  }).sort((a, b) => b.score - a.score);
  if (!ranked.length) return null;
  const { elementId, reason } = ranked[0];
  return { elementId, reason };
}
