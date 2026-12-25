import { milestoneLinks } from "./milestones.js";
import { archiveFamily, progressLabel, taskTree } from "./subtasks.js";
import { filterControls, matchesFilters } from "./filters.js";
import { fold, tagIndex, tagNames } from "./tags.js";
import { showTags, tagEditor, tagManager } from "./tag-panel.js";
import { priorities, validDeadline, captureElements, clock, day, durationOK, editTask, fits, minutes, schedule, toggle, validate } from "./domain.js";
import { firstSlot } from "./proposal.js";

const $ = id => document.getElementById(id);
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const label = e => e ? e.group + " · " + e.name + (e.archived ? " (archived)" : "") : "Unknown element";
const format = date => new Date(date + "T12:00").toLocaleDateString("en", {
  month: "short", day: "numeric", year: date.slice(0, 4) === day().slice(0, 4) ? undefined : "numeric",
});
function node(tag, name, text) {
  const item = document.createElement(tag);
  item.className = name;
  item.textContent = text;
  return item;
}

export function badges(task, scheduled, today = day()) {
  const box = node("span", "planning", "");
  if (priorities.includes(task.priority))
    box.append(node("span", "priority " + task.priority, task.priority + " priority"));
  if (validDeadline(task.deadline)) {
    const late = !task.done && task.deadline < today;
    const due = !task.done && task.deadline === today;
    box.append(node("span", late ? "late" : due ? "due-now" : "due",
      due ? "Due today" : (late ? "Past due · " : "Due ") + format(task.deadline)));
  }
  if (validDeadline(task.deadline) && scheduled > task.deadline)
    box.append(node("span", "warning", "Scheduled after deadline"));
  if (task.repeat) {
    const { frequency, weekdays, until } = task.repeat;
    const cadence = frequency === "weekly" ? "Weekly · " + (weekdays ?? []).map(i => days[i]).join(", ") : "Daily";
    box.append(node("span", "cadence", (task.done ? "History · " : "") + cadence +
      (until ? " through " + format(until) : "")));
  } else if (task.stopped) box.append(node("span", "", "Repeat stopped"));
  if (!scheduled && task.planWarning)
    box.append(node("span", "warning", task.planWarning + " · Edit to plan"));
  return box;
}

export function taskWorkspace(read, commit, startButton) {
  const dialog = $("task-dialog");
  const search = $("task-search");
  const filter = $("task-element");
  const sort = $("task-sort");
  const list = $("todo");
  const tags = tagEditor($("task-tags"), () => { $("task-error").textContent = ""; });
  const filters = filterControls($("task-filters"), refilter);
  tagManager($, read, commit, id => {
    if ($("task-filters-tag").value === id) {
      $("task-filters-tag").value = "";
      filters.refresh(read());
      refilter();
    }
  });
  const statuses = [...$("task-status").children];
  let status = "all";
  let afterSave, editing, originalBlock, suggestion, parent, children;
  let today, opened;
  const checks = [1, 2, 3, 4, 5, 6, 0].map(i => {
    const label = node("label", "", days[i]);
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = i;
    label.prepend(input);
    $("weekdays").append(label);
    return input;
  });
  function options() {
    $("task-slot").hidden = $("task-slot").disabled = !$("plan-now").checked;
    $("repeat-details").hidden = !$("repeat").value;
    $("weekdays").hidden = $("repeat").value !== "weekly";
    $("stop-repeat").hidden = !editing?.repeat;
  }
  $("repeat").onchange = () => {
    if (!checks.some(c => c.checked)) {
      const anchor = $("task-due").value || $("task-date").value || day();
      checks.find(c => +c.value === new Date(anchor + "T12:00").getDay()).checked = true;
    }
    options();
  };
  $("plan-now").onchange = options;
  $("stop-repeat").onclick = () => {
    if (commit(() => ({
      ...read(), tasks: read().tasks.map(t => {
        if (t.id !== editing.id) return t;
        const { repeat, ...rest } = t;
        return { ...rest, stopped: true };
      }),
    }), null, $("task-error"), opened)) dialog.close();
  };

  function proposal() {
    return {
      repeat: $("repeat").value ? {
        frequency: $("repeat").value,
        weekdays: $("repeat").value === "weekly" ? checks.filter(c => c.checked).map(c => +c.value) : [],
        until: $("repeat-end").value,
        calendar: $("repeat-plan").checked,
      } : null,
      deadline: $("task-due").value,
      priority: $("task-priority").value,
      action: $("task-title").value,
      elementId: $("task-choice").value,
      duration: Number($("task-length").value),
      slot: { date: $("task-date").value, start: minutes($("task-start").value) },
    };
  }

  function preview() {
    const due = $("task-due").value;
    $("family-warning").textContent = parent?.deadline && due > parent.deadline
      ? "Subtask deadline is after the parent deadline (" + parent.deadline + ")."
      : due && children.some(t => t.deadline > due) ? "Some subtasks are due after this parent deadline." : "";
    const { slot, duration } = proposal();
    const state = read();
    const ok = durationOK(duration);
    const blocks = schedule(state, slot.date, editing?.id);
    const available = slot.date && ok && fits(blocks, slot.start, duration);
    $("slot-note").textContent = !ok ? "Choose 5–180 whole minutes."
      : available ? "Available · Ends at " + clock(slot.start + duration)
      : "Choose a free slot within 08:00–20:00.";
    $("slot-note").classList.toggle("conflict", !available);
    if ($("task-due").value && slot.date > $("task-due").value)
      $("slot-note").textContent += " · Scheduled after deadline";
    suggestion = null;
    if (ok && !available && slot.date) {
      for (let start = Math.max(480, slot.start || 480); start + duration <= 1200; start++) {
        if (fits(blocks, start, duration)) {
          suggestion = { date: slot.date, start };
          break;
        }
      }
    }
    suggestion ??= firstSlot({ ...state, blocks: state.blocks.filter(b => b.taskId !== editing?.id) }, duration, new Date());
    $("free-slot").hidden = !suggestion || suggestion.date === slot.date && suggestion.start === slot.start;
    $("free-slot").textContent = suggestion ? "Use " + format(suggestion.date) + " at " + clock(suggestion.start) : "";
  }

  function apply(slot) {
    $("task-date").value = slot?.date ?? "";
    $("task-start").value = slot ? clock(slot.start) : "";
    $("task-error").textContent = "";
    preview();
  }

  function open(task, block, preferred = filter.value, callback, forParent) {
    const state = read(), tree = taskTree(state);
    if (task && tree.locked(task)) {
      $("series-result").hidden = false;
      $("series-message").textContent = tree.archived(task) ? "Archived family · Restore in Todo to edit."
        : task.parentId ? "Parent complete · Subtask history is read-only." : "Completed occurrence · History is read-only.";
      return;
    }
    afterSave = callback;
    editing = task;
    originalBlock = block;
    parent = forParent ?? tree.tasks.get(task?.parentId);
    children = tree.children.get(task?.id) ?? [];
    const choices = captureElements(state).map(e => new Option(label(e), e.id));
    if (task && !choices.some(option => option.value === task.elementId)) {
      choices.unshift(new Option(label(state.elements.find(e => e?.id === task.elementId)), task.elementId));
    }
    const select = $("task-choice");
    select.replaceChildren(...choices);
    select.disabled = !!parent;
    if (parent) select.value = parent.elementId;
    else if (task) select.value = task.elementId;
    else if (choices.some(option => option.value === preferred)) select.value = preferred;
    const note = $("family-note");
    note.hidden = !parent && !children.length;
    if (parent) {
      const names = tagNames(tagIndex(state), parent);
      note.textContent = "Subtask of " + parent.action + (parent.deadline ? " · Due " + parent.deadline : "") +
        ". Inherits PARA and tags" + (names.length ? " · #" + names.join(" · #") : " (none)") +
        ". Subtasks don’t repeat or carry over to the next occurrence.";
    } else if (children.length) {
      note.textContent = progressLabel(children) + ". PARA and tag changes apply to all subtasks. " +
        "Only subtasks enter planning suggestions. Repeating starts each occurrence without subtasks.";
    }
    $("task-heading").textContent = parent ? (task ? "Edit subtask" : "New subtask") : task ? "Edit task" : "New task";
    $("save-task").textContent = task ? "Save changes" : parent ? "Add subtask" : "Add task";
    $("save-task").disabled = !choices.length;
    $("task-due").value = task ? task.deadline ?? "" : parent?.deadline ?? "";
    $("task-priority").value = task?.priority ?? "";
    $("task-title").value = task?.action ?? "";
    $("task-length").value = task?.duration ?? 30;
    opened = JSON.stringify(state);
    const owner = task && state.elements.find(e => e?.id === task.elementId);
    $("task-tags").hidden = !!parent || !!owner?.archived || owner?.group === "Archives";
    tags.start(state, task);
    $("plan-option").hidden = !!block || !!children.length;
    $("plan-now").checked = (!task && !parent) || !!block;
    $("repeat-option").hidden = !!parent || !!task?.done;
    $("repeat").value = task?.repeat?.frequency ?? "";
    $("repeat-plan").checked = task?.repeat?.calendar ?? false;
    $("repeat-end").value = task?.repeat?.until ?? "";
    for (const c of checks) c.checked = task?.repeat?.weekdays?.includes(+c.value) ?? false;
    options();
    apply(block ?? firstSlot(state, 30, new Date()));
    if (!choices.length) $("task-error").textContent = "Create or restore a PARA element first.";
    dialog.showModal();
    $("task-title").focus();
  }

  $("add-task").onclick = () => open();
  $("close-task").onclick = $("discard-task").onclick = () => dialog.close();
  $("free-slot").onclick = () => apply(suggestion);
  for (const button of $("task-duration").querySelectorAll("button")) {
    button.onclick = () => {
      $("task-length").value = button.value;
      preview();
    };
  }
  $("task-form").oninput = () => {
    $("task-error").textContent = "";
    preview();
  };
  $("task-form").onsubmit = event => {
    event.preventDefault();
    const p = proposal();
    if (!$("plan-now").checked) p.slot = null;
    const id = editing?.id ?? crypto.randomUUID();
    const saved = commit(() => {
      const state = read();
      if (parent && !editing) return validate(state, { ...p, parentId: parent.id }, id);
      if (!editing) return tags.apply(validate(state, p, id, { allowUnscheduled: !afterSave }), "tasks", id);
      const current = state.tasks.find(t => t.id === id);
      const block = state.blocks.find(b => b.taskId === id);
      if (JSON.stringify([current, block]) !== JSON.stringify([editing, originalBlock]))
        throw Error("This task changed elsewhere. Reopen it before saving.");
      const next = editTask(state, id, p);
      return parent ? next : tags.apply(next, "tasks", id);
    }, p.slot?.date, $("task-error"), opened);
    if (!saved) {
      preview();
      return;
    }
    dialog.close();
    if (afterSave) return afterSave(id);
    reveal(id).focus();
  };

  const receipt = $("family-receipt"), undo = $("family-undo"), feedback = $("family-status");
  function report(text) {
    receipt.hidden = false;
    feedback.textContent = text;
    receipt.scrollIntoView({ block: "nearest" });
  }
  function changeArchive(task, count, archive, expected) {
    if (archive && !confirm("Delete “" + task.action + "” and its " + count +
        " subtasks from active Todo? They move to Archived together. Calendar blocks still reserve time. " +
        "Focus history and links stay intact. Restore the whole family in Todo.")) return;
    undo.hidden = true;
    if (!commit(() => archiveFamily(read(), task.id, archive), null, feedback, expected))
      return report(feedback.textContent);
    reset(false);
    report(archive ? "Family archived. Calendar reservations and Focus history kept." : "Task and subtasks restored.");
    if (archive) {
      const saved = JSON.stringify(read());
      undo.hidden = false;
      undo.onclick = () => changeArchive(task, count, false, saved);
      undo.focus({ preventScroll: true });
    } else reveal(task.id).focus();
  }

  function familyControls(item, task, tree, snapshot, element) {
    const family = tree.children.get(task.id) ?? [];
    const archived = tree.archived(task);
    const panel = node("div", "family-controls", "");
    if (family.length) {
      const progress = node("span", "family-progress", progressLabel(family));
      progress.style.setProperty("--done", family.filter(t => t.done).length / family.length * 100 + "%");
      panel.append(progress);
      const links = node("div", "family-links", "");
      for (const child of family) {
        const link = node("button", "", (child.done ? "✓ " : "○ ") + child.action);
        link.setAttribute("aria-label", "Show " + child.action + (child.done ? ", done" : ", open"));
        link.onclick = () => reveal(child.id).focus();
        links.append(link);
      }
      panel.append(links);
    }
    if (!archived && !task.done && element && !element.archived && element.group !== "Archives") {
      const add = node("button", "add-subtask", "＋ Subtask");
      add.setAttribute("aria-label", "Add subtask to " + task.action);
      add.onclick = () => open(null, null, task.elementId, null, task);
      panel.append(add);
    }
    if (family.length) {
      const remove = node("button", "archive-family", archived ? "Restore family" : "Delete family");
      remove.setAttribute("aria-label", remove.textContent + " · " + task.action);
      remove.onclick = () => changeArchive(task, family.length, !archived, JSON.stringify(snapshot));
      panel.append(remove);
    }
    if (panel.childElementCount) item.append(panel);
  }

  function row(task, block, element, names, tree, milestones) {
    const item = node("div", "row", "");
    item.dataset.id = task.id;
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = task.done;
    check.setAttribute("aria-label", "Complete " + task.action);
    check.title = task.done ? "Reopen task" : "Mark done";
    check.disabled = tree.locked(task);
    if (task.parentId) check.setAttribute("aria-label", "Complete " + tree.title(task));
    const snapshot = read();
    check.onkeydown = event => {
      if (event.repeat && event.key === " ") event.preventDefault();
    };
    check.onclick = event => {
      if (event.detail > 1) event.preventDefault();
    };
    check.onchange = () => {
      const index = [...list.querySelectorAll("input")].indexOf(check);
      const family = task.parentId || tree.children.has(task.id);
      if (family) receipt.hidden = true;
      const saved = commit(() => toggle(read(), task.id), null, family ? feedback : $("series-message"), JSON.stringify(snapshot));
      if (!saved && family) report(feedback.textContent);
      if ($("series-message").textContent) $("series-result").hidden = false;
      const visible = [...list.querySelectorAll("input:enabled")].filter(input => input.getClientRects().length);
      (visible[index] ?? visible.at(-1) ?? statuses.find(b => b.value === status)).focus();
    };
    const edit = node("button", "task-edit", "");
    edit.setAttribute("aria-label", "Edit " + task.action);
    edit.disabled = check.disabled;
    edit.onclick = () => open(task, block);
    const title = node("span", "task-name", task.action + (task.example ? " · Example" : ""));
    const category = node("span", "category", label(element));
    category.dataset.group = element?.archived ? "Archives" : element?.group;
    const meta = node("span", "task-meta", "");
    const when = block ? (block.date === today ? "Today" : format(block.date)) + " · " + clock(block.start) : "Unscheduled";
    meta.append(node("span", "when", when), node("span", "length", task.duration + " min"), category);
    const flags = badges(task, block?.date, today);
    for (const title of milestones ?? []) flags.append(node("span", "milestone-tag", "Milestone · " + title));
    const heading = node("span", "task-heading", "");
    if (task.parentId) {
      const root = tree.root(task);
      heading.append(node("span", "parent-name", "Subtask of " + root.action));
      if (root.deadline && task.deadline > root.deadline)
        flags.append(node("span", "warning", "Due after parent deadline · " + format(root.deadline)));
    }
    heading.append(title);
    if (flags.childElementCount) heading.append(flags);
    edit.append(heading, meta);
    if (names.length) {
      const labels = node("span", "tag-list", "");
      showTags(labels, names);
      heading.append(labels);
      edit.setAttribute("aria-label", "Edit " + task.action + ", tags " + names.join(", "));
    }
    if (task.parentId) edit.setAttribute("aria-label", "Edit " + tree.title(task) + ", inherited tags " + (names.join(", ") || "none"));
    item.append(check, edit);
    if (tree.archived(task)) item.append(node("span", "finished", "Archived"));
    else if (!task.done) {
      startButton(item, task);
      const focus = item.lastElementChild;
      focus.className = "start-task";
      focus.title = "Start focus";
      focus.setAttribute("aria-label", task.parentId ? "Start focus on " + tree.title(task) : "Start focus");
      focus.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 4L20 12L7 20Z"/></svg><span>Focus</span>';
    } else item.append(node("span", "finished", "Done"));
    if (!task.parentId) familyControls(item, task, tree, snapshot, element);
    return item;
  }

  function draw() {
    today = day();
    $("task-day").textContent = new Date().toLocaleDateString("en", { weekday: "long", month: "long", day: "numeric" });
    const state = read();
    const blocks = new Map(state.blocks.map(b => [b.taskId, b]));
    const elements = new Map(state.elements.filter(Boolean).map(e => [e.id, e]));
    const query = fold(search.value);
    const index = tagIndex(state), tree = taskTree(state);
    const goals = milestoneLinks(state, "taskIds");
    const selected = filters.read();
    filter.classList.toggle("filtered", !!filter.value);
    const active = !!query || !!filter.value || !!Object.keys(selected).length;
    const groups = { Overdue: [], Today: [], Upcoming: [], Unscheduled: [], Done: [], Archived: [] };
    const counts = { all: 0, open: 0, done: 0 };
    let total = 0;
    let scheduled = 0, finished = 0;
    for (const task of state.tasks) {
      const block = blocks.get(task.id);
      const archived = tree.archived(task);
      if (!archived && block?.date === today) {
        scheduled++;
        if (task.done) finished++;
      }
      const element = elements.get(task.elementId);
      if (filter.value && filter.value !== task.elementId) continue;
      if (!matchesFilters(selected, element, tree.root(task), task, today)) continue;
      const names = tagNames(index, tree.root(task));
      if (query && !fold([tree.title(task), label(element), ...names.map(n => "#" + n)].join(" ")).includes(query)) continue;
      const key = task.done ? "done" : "open";
      if (!archived) {
        counts.all++;
        counts[key]++;
      }
      if (status !== "all" && status !== key) continue;
      const group = archived ? "Archived" : task.done ? "Done" : !block ? "Unscheduled" : block.date < today ? "Overdue"
        : block.date === today ? "Today" : "Upcoming";
      groups[group].push({ task, block, element, names });
      if (!archived && !tree.children.has(task.id)) total += task.duration;
    }
    for (const button of statuses) {
      button.setAttribute("aria-pressed", String(button.value === status));
      button.textContent = button.value[0].toUpperCase() + button.value.slice(1) + " " + counts[button.value];
    }
    $("today-total").textContent = scheduled ? finished + " of " + scheduled + " done today" : "No tasks today";
    $("task-ring").style.setProperty("--progress", (finished / (scheduled || 1)) * 100 + "%");
    const count = counts[status];
    $("task-count").textContent = count + (count === 1 ? " task" : " tasks") + " · " +
      (total >= 60 ? Math.floor(total / 60) + "h " : "") + (total % 60 || !total ? total % 60 + "m" : "");
    $("reset-tasks").hidden = !active && !search.value && status === "all" && sort.value === "time";
    if (groups.Archived.length) $("task-count").textContent += " · " + groups.Archived.length + " archived";
    const expanded = new Map([...list.querySelectorAll("details")].map(d => [d.dataset.group, d.open]));
    list.replaceChildren();
    for (const [name, entries] of Object.entries(groups)) {
      if (!entries.length) continue;
      const done = name === "Done" || name === "Archived";
      const section = node(done ? "details" : "div", "task-group", "");
      section.dataset.group = name;
      if (done) section.open = expanded.get(name) ?? (status === "done" || active);
      const heading = node(done ? "summary" : "h2", "", name);
      if (name === "Overdue") heading.classList.add("past-slot");
      heading.append(node("span", "", entries.length));
      section.append(heading);
      entries.sort((a, b) => {
        if (sort.value === "title") return a.task.action.localeCompare(b.task.action);
        if (sort.value === "priority" && a.block?.date !== b.block?.date)
          return (a.block?.date ?? "").localeCompare(b.block?.date ?? "");
        const priority = priorities.indexOf(b.task.priority) - priorities.indexOf(a.task.priority);
        const deadline = (a.task.deadline || "z").localeCompare(b.task.deadline || "z");
        if (sort.value === "priority" && (priority || deadline)) return priority || deadline;
        if (sort.value === "deadline" && (deadline || priority)) return deadline || priority;
        const delta = a.task.duration - b.task.duration;
        if (["short", "long"].includes(sort.value) && delta) return sort.value === "short" ? delta : -delta;
        return (a.block?.date ?? "").localeCompare(b.block?.date ?? "") ||
          (a.block?.start ?? 0) - (b.block?.start ?? 0);
      });
      for (const { task, block, element, names } of entries)
        section.append(row(task, block, element, names, tree, goals.get(task.id)));
      list.append(section);
    }
    if (!count && !groups.Archived.length) {
      const empty = node("div", "no-tasks", "");
      empty.append(node("h2", "", state.tasks.length ? "No matching tasks" : "Plan your first task"),
        state.tasks.length ? "Reset filters or try a different search." : "Use Add task to reserve time on your calendar.");
      list.append(empty);
    }
  }

  function reset(focus = true) {
    filters.reset();
    filters.refresh(read());
    search.value = filter.value = "";
    status = "all";
    sort.value = "time";
    list.replaceChildren();
    draw();
    if (focus) search.focus();
  }
  $("reset-tasks").onclick = () => reset();
  for (const button of statuses) button.onclick = () => {
    status = button.value;
    list.replaceChildren();
    draw();
  };
  function refilter() {
    list.replaceChildren();
    draw();
  }
  filter.onchange = search.oninput = refilter;
  sort.onchange = draw;
  document.addEventListener("keydown", event => {
    if ($("tasks").hidden || document.querySelector("dialog[open]") || !event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code !== "KeyN" && !(event.shiftKey && event.code === "KeyF")) return;
    event.preventDefault();
    if (event.code === "KeyN") open();
    else search.focus();
  });

  function reveal(id) {
    const find = () => [...list.querySelectorAll("[data-id]")].find(row => row.dataset.id === id);
    if (!find()) reset();
    const item = find();
    const done = item.closest("details");
    if (done) done.open = true;
    // Completed recurring tasks have no enabled edit button.
    item.tabIndex = -1;
    return item.querySelector(".task-edit:enabled") ?? item;
  }

  return {
    open, reset, reveal,
    clearReceipt() {
      receipt.hidden = undo.hidden = true;
      undo.onclick = null;
    },
    refreshDay() { if (today !== day()) draw(); },
    render() {
      const state = read();
      filters.refresh(state);
      const selected = filter.value;
      const choices = new Map(captureElements(state).map(e => [e.id, label(e)]));
      for (const task of state.tasks) {
        if (!choices.has(task.elementId))
          choices.set(task.elementId, label(state.elements.find(e => e?.id === task.elementId)));
      }
      filter.replaceChildren(new Option("All elements", ""),
        ...Array.from(choices, ([id, name]) => new Option(name, id)));
      filter.value = choices.has(selected) ? selected : "";
      draw();
    },
  };
}
