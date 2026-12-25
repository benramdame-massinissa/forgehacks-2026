export const clean = text => text.normalize().trim().replace(/\s+/gu, " ");
export const fold = text => clean(text).toLowerCase();

export function tagName(value) {
  const name = typeof value === "string" && clean(value);
  if (!name || name.length > 80 || /[\x00-\x1f\x7f]/.test(name))
    throw Error("Enter a tag name of 1–80 characters.");
  return name;
}

// An absent collection or assignment is the original v1 representation.
export function tagIndex({ tags = [], tasks, notes = [] }) {
  if (!Array.isArray(tags)) throw Error("Invalid tag list.");
  const byId = new Map(), names = new Set();
  for (const tag of tags) {
    if (!tag || typeof tag.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(tag.id) ||
        Object.keys(tag).some(key => !["id", "name"].includes(key)) || tagName(tag.name) !== tag.name)
      throw Error("Invalid tag or unsupported fields.");
    const key = fold(tag.name);
    if (byId.has(tag.id) || names.has(key)) throw Error("Duplicate tag ID or name.");
    byId.set(tag.id, tag.name);
    names.add(key);
  }
  for (const rows of [tasks, notes]) {
    for (const row of rows) {
      if (!Object.hasOwn(row, "tagIds")) continue;
      const ids = row.tagIds;
      if (!Array.isArray(ids) || new Set(ids).size !== ids.length || !ids.every(id => byId.has(id)))
        throw Error("Invalid, missing or duplicate tag link.");
    }
  }
  return byId;
}

export function tagNames(index, item) {
  return (item?.tagIds ?? []).map(id => index.get(id));
}

// Resolve a draft only when its item is saved. The first spelling wins.
export function assignTags(state, type, id, names) {
  const tags = [...(state.tags ?? [])];
  const existing = new Map(tags.map(tag => [fold(tag.name), tag.id]));
  const tagIds = new Set();
  for (const value of names) {
    const name = tagName(value);
    const key = fold(name);
    if (!existing.has(key)) {
      const id = crypto.randomUUID();
      tags.push({ id, name });
      existing.set(key, id);
    }
    tagIds.add(existing.get(key));
  }
  const found = state[type].filter(row => row.id === id);
  if (found.length !== 1) throw Error("Item unavailable. Reopen it before tagging.");
  const item = found[0];
  const owner = state.elements.find(e => e.id === item.elementId);
  if (item.parentId || item.familyArchived || !owner || owner.archived || owner.group === "Archives" || (item.done && item.repeat))
    throw Error("Cannot tag a read-only item.");
  const next = { ...state, tags, [type]: state[type].map(row =>
    row === item ? { ...item, tagIds: [...tagIds] } : row) };
  tagIndex(next);
  return next;
}

export function changeTag(state, id, value) {
  const index = tagIndex(state);
  if (!index.has(id)) throw Error("Tag no longer available.");
  if (value !== null) {
    const name = tagName(value);
    if (state.tags.some(t => t.id !== id && fold(t.name) === fold(name)))
      throw Error("That name is already in use. Choose a different name.");
    return { ...state, tags: state.tags.map(t => t.id === id ? { id, name } : t) };
  }
  const unlink = rows => rows.map(row => row.tagIds?.includes(id)
    ? { ...row, tagIds: row.tagIds.filter(ref => ref !== id) } : row);
  const next = { ...state, tags: state.tags.filter(t => t.id !== id), tasks: unlink(state.tasks) };
  if (state.notes) next.notes = unlink(state.notes);
  return next;
}
