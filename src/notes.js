import { activeGroups } from "./domain.js";

export function writable(element) {
  return element && !element.archived && activeGroups.includes(element.group);
}

export function notesFor(state, element, query = "") {
  const term = query.trim().toLowerCase();
  const matches = text => text.toLowerCase().includes(term);
  return (Array.isArray(state.notes) ? state.notes : [])
    .filter(n => n?.elementId === element.id && typeof n.title === "string" &&
      typeof n.body === "string" && (matches(String(element.name)) ||
        matches(n.title) || matches(n.body)))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

// Compare the record the writer actually saw, including its revision.
export function changeNote(state, elementId, id, original, draft, now = Date.now()) {
  const owners = state.elements.filter(e => e?.id === elementId);
  if (!elementId || owners.length !== 1 || !writable(owners[0]))
    throw Error("Notebook unavailable. Restore its element before editing.");
  const notes = state.notes === undefined ? [] : state.notes;
  if (!Array.isArray(notes) || typeof id !== "string" || !id.trim())
    throw Error("Invalid notebook data.");
  const found = notes.filter(n => n?.id === id);
  if (found.length !== (original ? 1 : 0) || (original &&
      (original.elementId !== elementId || JSON.stringify(found[0]) !== JSON.stringify(original))))
    throw Error("This note changed elsewhere. Copy your edits before reopening.");
  if (draft === null && original) {
    // Approved tasks survive deletion, but must not keep dangling note links.
    const tasks = state.tasks.map(task => {
      if (task.sourceNoteId !== id) return task;
      const { sourceNoteId, sourceRevision, sourceAction, ...independent } = task;
      return independent;
    });
    return { ...state, tasks, notes: notes.filter(n => n !== found[0]) };
  }
  if (typeof draft?.title !== "string" || !draft.title.trim() || /[\r\n]/.test(draft.title))
    throw Error("Give your note a title.");
  if (typeof draft.body !== "string" || !draft.body.trim())
    throw Error("Write something in the note first.");
  const record = {
    ...original, id, elementId, title: draft.title, body: draft.body,
    createdAt: original?.createdAt ?? now,
    updatedAt: original ? Math.max(now, original.updatedAt + 1) : now,
  };
  return { ...state, notes: original
    ? notes.map(n => n === found[0] ? record : n) : [...notes, record] };
}
