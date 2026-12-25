import { checkFamilies, progressLabel } from "./subtasks.js";
import { clean, fold, tagIndex, tagNames } from "./tags.js";
import { matchesFilters } from "./filters.js";
import { day, activeGroups, clock, validDeadline } from "./domain.js";

export const limit = 5;

// Rank within each type. Keep saved order for ties, even for identical titles.
function matches(entries, query, filters, today, cap) {
  const ranks = [[], [], [], []];
  let count = 0;
  for (const { hit, name, context, text, body, task, item } of entries) {
    if (!matchesFilters(filters, hit.owner, item, task, today)) continue;
    const rank = name === query ? 0 : name.startsWith(query) ? 1 : name.includes(query) ? 2 : 3;
    let snippet = "";
    if (rank === 3 && !context.includes(query)) {
      const at = body.indexOf(query);
      if (at < 0) continue;
      const start = Math.max(0, at - 32);
      snippet = (start ? "…" : "") + text.slice(start, start + 120) + (text.length > start + 120 ? "…" : "");
    }
    count++;
    if (ranks[rank].length < cap) ranks[rank].push({ ...hit, snippet });
  }
  return { count, hits: ranks.flat().slice(0, cap) };
}

// One transient index per open dialog. No saved index or cross-workspace cache.
export function searchIndex(state) {
  const tags = tagIndex(state);
  const owners = new Map(state.elements.filter(e =>
    e?.id && (e.archived || e.group === "Archives" || activeGroups.includes(e.group))
  ).map(e => [e.id, e]));
  const tree = checkFamilies(state), tasks = tree.tasks;
  const slots = new Map(state.blocks.map(block => [block.taskId, block]));
  const types = [];

  function group(type, label, rows, describe) {
    const entries = [];
    for (const row of rows) {
      const match = describe(row);
      if (!match) continue;
      const { title, owner, details, body, task } = match;
      const archived = owner?.archived || owner?.group === "Archives";
      const item = task ? tree.root(task) : row;
      const meta = [archived && "Archived", ...details,
        ...tagNames(tags, item).map(name => "#" + name)].filter(Boolean).join(" · ");
      const text = body ? clean(body) : "";
      const hit = { type, row, owner, title, meta };
      entries.push({ hit, task, item, name: fold(title), context: fold(meta), text, body: text.toLowerCase() });
    }
    types.push({ type, label, entries });
  }

  function work(task, block) {
    const owner = owners.get(task.elementId);
    return {
      title: task.action, owner, task,
      details: [tree.archived(task) && "Archived family",
        task.parentId && "Subtask of " + tree.root(task).action,
        tree.children.has(task.id) && progressLabel(tree.children.get(task.id)),
        block && block.date + " " + clock(block.start), owner?.name,
        task.done ? "Done" : "Open", task.deadline && "Due " + task.deadline],
    };
  }
  group("tasks", "Tasks", state.tasks, task => work(task, slots.get(task.id)));
  group("notes", "Notes", state.notes ?? [], note => {
    const owner = owners.get(note?.elementId);
    return owner && typeof note.title === "string" && typeof note.body === "string" &&
      { title: note.title, owner, details: [owner.name], body: note.body };
  });
  group("para", "PARA elements", owners.values(), owner =>
    ({ title: owner.name, owner, details: [owner.group] }));
  group("calendar", "Calendar blocks", state.blocks, block => {
    const task = tasks.get(block.taskId);
    return task && validDeadline(block.date) && Number.isInteger(block.start) && work(task, block);
  });

  return (input, filters = {}, cap = limit, today = day()) => {
    const query = fold(input);
    const groups = query || Object.keys(filters).length ? types.map(({ type, label, entries }) =>
      ({ type, label, ...matches(entries, query, filters, today, cap) })).filter(group => group.count) : [];
    return { groups, empty: !tasks.size && !owners.size };
  };
}
