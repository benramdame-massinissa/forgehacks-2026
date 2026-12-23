import { captureElements, priorities, validDeadline, validate } from "./domain.js";
import { checkedCatalog, checkedDraft, exact } from "./server-proposal.js";
import { firstSlot } from "./proposal.js";

export function context(state, note) {
  const found = state.notes?.filter(n => n?.id === note.id);
  if (!note.id || found?.length !== 1 || JSON.stringify(found[0]) !== JSON.stringify(note) ||
      !captureElements(state).some(e => e.id === note.elementId))
    throw Error("Source changed, deleted or archived. Copy drafts and reopen the saved note.");
  return {
    note: { title: note.title, body: note.body },
    catalog: captureElements(state).map(({ id, name, group }) => ({ id, name, group })),
  };
}

export function checkInput(input) {
  if (!exact(input, ["note", "catalog"]) || !exact(input.note, ["title", "body"]) ||
      typeof input.note.title !== "string" || !input.note.title.trim() || input.note.title.length > 250 ||
      typeof input.note.body !== "string" || !input.note.body.trim() || input.note.body.length > 6000)
    throw Error("Use a saved title (1–250 characters) and body (1–6,000 characters).");
  checkedCatalog(input.catalog);
  return input;
}

const normalize = action => action.trim().toLowerCase().replace(/\s+/g, " ");

export function checkPlan(result, input) {
  const { catalog, note } = checkInput(input);
  if (!exact(result, ["actions"]) || !Array.isArray(result.actions) || result.actions.length > 5)
    throw Error("Invalid plan.");
  const seen = new Set();
  return result.actions.map(item => {
    if (!exact(item, ["action", "elementId", "duration", "quote", "deadline", "priority"]))
      throw Error("Invalid action.");
    const { quote, deadline, priority, ...fields } = item;
    const draft = checkedDraft(fields, catalog);
    const key = normalize(draft.action);
    if (seen.has(key) || typeof quote !== "string" || !quote.trim() || quote.length > 250 ||
        !note.body.includes(quote) || (deadline !== null && !validDeadline(deadline)) ||
        (priority !== null && !priorities.includes(priority))) throw Error("Invalid details.");
    seen.add(key);
    return { ...draft, quote, deadline: deadline ?? "", priority: priority ?? "" };
  });
}

export function offline(input, elementId) {
  const actions = [];
  for (const line of input.note.body.split("\n")) {
    const quote = line.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, "")
      .replace(/^(?:\[ \]|todo:|next:|I need to)\s+/i, "").trim();
    const action = quote.replace(/\*\*|==/g, "");
    if (quote.length > 250 || /[\x00-\x1f\x7f]/.test(action) ||
        !/^(?:write|build|draft|prepare|review|read|finish|send|design|create|plan|study|practice|solve|submit|call|edit|collect|record|sketch|book|email|check|schedule|confirm|research|update|test|share|order|buy|ask|compare|outline|print|make|organize|publish)\s+\S/i.test(action) ||
        actions.some(a => normalize(a.action) === normalize(action))) continue;
    const estimate = action.match(/\b(\d{1,3})\s*(?:m|min|minutes?)\b/i);
    const duration = estimate ? Math.max(5, Math.min(180, Number(estimate[1]))) : 30;
    actions.push({ action, quote, elementId, duration, deadline: null, priority: null });
    if (actions.length === 5) break;
  }
  return { actions };
}

export function approved(state, note, original) {
  return state.tasks.some(t => t.sourceNoteId === note.id && t.sourceRevision === note.updatedAt &&
    t.sourceAction === normalize(original));
}

export function suggestSlots(state, note, actions, now) {
  context(state, note);
  let preview = state;
  return actions.filter(a => !approved(state, note, a.action)).map(a => {
    const slot = firstSlot(preview, a.duration, now);
    const draft = { ...a, slot };
    if (slot) preview = validate(preview, draft, crypto.randomUUID());
    return draft;
  });
}

export function approve(state, note, original, draft, id = crypto.randomUUID()) {
  const { catalog } = context(state, note);
  if (approved(state, note, original)) throw Error("Already scheduled from this note.");
  const { slot, deadline, priority, ...fields } = draft;
  if (!catalog.some(e => e.id === fields.elementId))
    throw Error("Destination archived or removed. Choose another active element.");
  const checked = checkedDraft(fields, catalog);
  const next = validate(state, { ...checked, slot, deadline, priority }, id);
  Object.assign(next.tasks.at(-1), {
    sourceNoteId: note.id, sourceRevision: note.updatedAt, sourceAction: normalize(original),
  });
  return next;
}
