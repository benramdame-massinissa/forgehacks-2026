// Each child is a normal task. Only the root owns tags, recurrence and archive
// state. Keep elementId on every task for existing PARA and Calendar readers.
export function taskTree(state) {
  const tasks = new Map(), children = new Map();
  for (const task of state.tasks) {
    tasks.set(task.id, task);
    if (!Object.hasOwn(task, "parentId")) continue;
    if (!children.has(task.parentId)) children.set(task.parentId, []);
    children.get(task.parentId).push(task);
  }
  const root = task => tasks.get(task.parentId) ?? task;
  const archived = task => !!root(task).familyArchived;
  const locked = task => archived(task) || !!(root(task).done && (task.parentId || task.repeat));
  const title = task => task.action + (task.parentId ? " · " + root(task).action : "") +
    (archived(task) ? " · Archived" : "");
  return { tasks, children, root, archived, locked, title };
}

export function checkFamilies(state) {
  const tree = taskTree(state);
  if (!tree.children.size && !state.tasks.some(t => "familyArchived" in t)) return tree;
  if (tree.tasks.size !== state.tasks.length) throw Error("Duplicate task ID.");
  const linked = new Set();
  for (const [id, children] of tree.children) {
    const parent = tree.tasks.get(id);
    if (typeof id !== "string" || !id.trim() || !parent || "parentId" in parent || typeof parent.done !== "boolean")
      throw Error("Missing, circular or nested subtask parent.");
    for (const child of children) {
      if (typeof child.id !== "string" || !child.id.trim() || typeof child.done !== "boolean")
        throw Error("Invalid subtask identity or status.");
      if (child.elementId !== parent.elementId || "tagIds" in child)
        throw Error("Subtasks must inherit PARA and tags.");
      if (["repeat", "stopped", "previousId", "seriesId", "planWarning",
        "sourceNoteId", "sourceRevision", "sourceAction"].some(k => k in child))
        throw Error("Subtasks cannot repeat or have independent source links.");
      if (parent.done && !child.done) throw Error("A completed parent has unfinished subtasks.");
    }
  }
  for (const task of state.tasks) {
    if ("familyArchived" in task && (task.familyArchived !== true || !tree.children.has(task.id)))
      throw Error("Invalid task archive.");
    if (state.focus?.active?.taskId === task.id && (task.parentId || tree.children.has(task.id)) &&
        (task.done || tree.archived(task))) throw Error("Invalid Focus link to an inactive task.");
  }
  for (const { taskId } of state.blocks) {
    if (!tree.children.has(taskId) && !tree.tasks.get(taskId)?.parentId) continue;
    if (linked.has(taskId)) throw Error("Duplicate Calendar link in task family.");
    linked.add(taskId);
  }
  return tree;
}

export function archiveFamily(state, id, archive) {
  const tree = checkFamilies(state);
  const parent = tree.tasks.get(id);
  if (!tree.children.has(id) || tree.archived(parent) === archive)
    throw Error("Task family changed. Review it again.");
  const active = tree.tasks.get(state.focus?.active?.taskId);
  if (active && tree.root(active) === parent) throw Error("Finish Focus before archiving this family.");
  const { familyArchived, ...rest } = parent;
  return { ...state, tasks: state.tasks.map(t => t !== parent ? t :
    archive ? { ...rest, familyArchived: true } : rest) };
}

export function progressLabel(children) {
  return children.filter(t => t.done).length + " of " + children.length +
    (children.length === 1 ? " subtask done" : " subtasks done");
}
