export function matchesFilters({ element, tag, status, deadline, priority }, owner, item, task, today) {
  if (element && owner?.id !== element) return false;
  if (tag && !item?.tagIds?.includes(tag)) return false;
  if (!task) return !status && !deadline && !priority;
  if (status && status !== (task.done ? "done" : "open")) return false;
  if (priority && priority !== (task.priority || "none")) return false;
  if (!deadline) return true;
  if (deadline === "none") return !task.deadline;
  if (!task.deadline) return false;
  if (deadline === "overdue") return !task.done && task.deadline < today;
  if (deadline === "today") return task.deadline === today;
  if (deadline === "future") return task.deadline > today;
  return task.deadline === deadline;
}

// Active values stay visible, including when another tab removes a selection.
export function filterControls(container, onChange, global = false) {
  const controls = new Map();
  function add(key, title, choices = []) {
    const label = document.createElement("label");
    const select = document.createElement("select");
    select.id = container.id + "-" + key;
    select.append(new Option("Any " + title.toLowerCase(), ""), ...choices.map(([value, name]) => new Option(name, value)));
    select.onchange = onChange;
    controls.set(key, select);
    label.append(title, select);
    container.append(label);
  }
  add("tag", "Tag");
  add("priority", "Priority", [["high", "High"], ["medium", "Medium"], ["low", "Low"], ["none", "No priority"]]);
  add("deadline", "Deadline");
  if (global) {
    add("element", "PARA element");
    add("status", "Status", [["open", "Open"], ["done", "Done"]]);
  }
  function options(key, title, entries) {
    const select = controls.get(key), selected = select.value;
    select.replaceChildren(new Option(title, ""), ...entries.map(([value, name]) => new Option(name, value)));
    if (selected && !entries.some(([value]) => value === selected))
      select.append(new Option("Unavailable · reset", selected));
    select.value = selected;
  }
  function refresh(state) {
    options("tag", "All tags", (state.tags ?? []).map(t => [t.id, "#" + t.name]));
    const dates = new Set(state.tasks.map(t => t.deadline).filter(Boolean));
    options("deadline", "Any deadline", [["overdue", "Overdue"], ["today", "Today"],
      ["future", "After today"], ["none", "No deadline"], ...[...dates].sort().map(d => [d, d])]);
    if (global) options("element", "All elements", state.elements.filter(Boolean).map(e =>
      [e.id, (e.archived || e.group === "Archives" ? "Archived" : e.group) + " · " + e.name]));
  }
  return {
    refresh,
    read() {
      const filters = {};
      for (const [key, select] of controls) {
        select.classList.toggle("filtered", !!select.value);
        if (select.value) filters[key] = select.value;
      }
      return filters;
    },
    reset() {
      for (const select of controls.values()) select.value = "";
    },
  };
}
