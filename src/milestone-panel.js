import { day } from "./domain.js";
import { taskTree } from "./subtasks.js";
import { addMilestone, archivedElement, editMilestone, goalWindow, milestoneProgress,
  removeMilestone, setCompletion } from "./milestones.js";

function node(tag, text, className = "") {
  const item = document.createElement(tag);
  item.textContent = text;
  item.className = className;
  return item;
}

const dates = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const format = date => dates.format(new Date(date + "T12:00"));
const archived = n => n ? " (" + n + " archived)" : "";
function counts({ tasks, owners, tasksDone, archivedTasks, archivedElements }) {
  return tasksDone + " of " + tasks.length + (tasks.length === 1 ? " task done" : " tasks done") +
    archived(archivedTasks) + " · " + owners.length + (owners.length === 1 ? " PARA element" : " PARA elements") +
    archived(archivedElements);
}

function status(m, today) {
  if (m.completedOn) return "Completed " + format(m.completedOn);
  return m.due < today ? "Overdue" : m.due === today ? "Due today" : "Open";
}

export function workPicker($, prefix) {
  const search = $(prefix + "-search");
  const tasks = $(prefix + "-tasks"), elements = $(prefix + "-elements");

  function selected(box) {
    return [...box.querySelectorAll("input:checked")].map(input => input.value);
  }

  function refreshChoices() {
    const query = search.value.toLowerCase().trim();
    for (const box of [tasks, elements]) {
      let visible = 0;
      for (const label of box.querySelectorAll("label")) {
        label.hidden = !label.textContent.toLowerCase().includes(query);
        if (!label.hidden) visible++;
      }
      box.lastElementChild.hidden = !!visible;
      const task = box === tasks;
      $(prefix + (task ? "-task-count" : "-element-count")).textContent =
        (task ? "Tasks" : "PARA elements") + " · " + selected(box).length + " selected";
    }
  }

  function choices(box, rows, links, inactive, name) {
    const chosen = new Set(links);
    box.replaceChildren();
    for (const row of rows) {
      if (inactive(row) && !chosen.has(row.id)) continue;
      const label = node("label", name(row));
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.value = row.id;
      checkbox.checked = chosen.has(row.id);
      label.prepend(checkbox);
      box.append(label);
    }
    box.append(node("small", "No matching items."));
    box.scrollTop = 0;
  }
  search.oninput = tasks.onchange = elements.onchange = refreshChoices;
  search.onkeydown = event => {
    if (event.key === "Enter") event.preventDefault();
  };

  function populate(state, m) {
    const tree = taskTree(state);
    search.value = "";
    choices(tasks, state.tasks.filter(t => t.id !== m?.firstTaskId), m?.taskIds, tree.archived, t =>
      tree.title(t) + (t.done ? " · Done" : "") + (t.deadline ? " · " + format(t.deadline) : ""));
    choices(elements, state.elements, m?.elementIds, archivedElement, e =>
      e.name + " · " + (archivedElement(e) ? "Archived" : e.group));
    refreshChoices();
  }
  return {
    populate,
    selection: () => ({ taskIds: selected(tasks), elementIds: selected(elements) }),
    clear() { tasks.replaceChildren(); elements.replaceChildren(); },
  };
}

export function milestonePanel($, read, commit, reveal) {
  const panel = $("milestones"), list = $("milestone-list"), add = $("milestone-add");
  const dialog = $("milestone-dialog"), form = $("milestone-form"), error = $("milestone-error");
  const title = $("milestone-title"), due = $("milestone-due");
  const picker = workPicker($, "milestone");
  const message = $("milestone-status"), undo = $("milestone-undo");
  const review = $("weekly-milestones"), targets = $("weekly-targets");
  let draft, receipt, rendered, renderedDay;

  function open(m) {
    const state = read();
    const { start, end } = goalWindow(state.goal.endDate);
    draft = { id: m?.id, expected: JSON.stringify(state) };
    $("milestone-heading").textContent = m ? "Edit milestone" : "Add milestone";
    $("milestone-delete").hidden = !m;
    $("milestone-save").disabled = $("milestone-delete").disabled = false;
    error.textContent = "";
    title.value = m?.title ?? "";
    due.min = start;
    due.max = end;
    const today = day();
    due.value = m?.due ?? (today < start ? start : today > end ? end : today);
    $("milestone-range").textContent = "Goal dates · " + format(start) + " – " + format(end);
    picker.populate(state, m);
    dialog.showModal();
    dialog.scrollTop = 0;
    title.focus();
  }
  add.onclick = () => open();
  $("milestone-cancel").onclick = () => dialog.close();
  dialog.onclose = () => {
    if (dialog.open) return;
    draft = null;
    picker.clear();
  };
  window.addEventListener("hashchange", () => dialog.close());

  function focusRow(id) {
    const row = [...list.children].find(item => item.dataset.id === id);
    (row?.querySelector(".guide-actions button") ?? add).focus();
  }

  function save(change, id) {
    if (!commit(change, null, error, draft.expected)) return;
    dialog.close();
    message.textContent = id ? "Milestone saved." : "Milestone deleted. Linked work kept.";
    focusRow(id);
  }

  form.onsubmit = event => {
    event.preventDefault();
    if (!dialog.open || !draft) return;
    const id = draft.id ?? crypto.randomUUID();
    const values = { title: title.value, due: due.value, ...picker.selection() };
    save(() => (draft.id ? editMilestone : addMilestone)(read(), id, values), id);
  };

  $("milestone-delete").onclick = () => {
    if (!draft?.id || !dialog.open || !confirm("Delete this milestone and its links? Tasks and PARA elements stay in your planner. This cannot be undone.")) return;
    save(() => removeMilestone(read(), draft.id));
  };

  function changedElsewhere() {
    receipt = draft = null;
    undo.hidden = true;
    message.textContent = "";
    if (dialog.open) {
      // Keep the text available to copy, but never save a draft over new data.
      error.textContent = "Planner changed elsewhere. Copy any edits, then cancel and reopen.";
      $("milestone-save").disabled = $("milestone-delete").disabled = true;
    }
  }

  function reset() {
    dialog.close();
    changedElsewhere();
    panel.open = false;
    list.replaceChildren();
    targets.replaceChildren();
  }

  function toggle(m, snapshot) {
    const date = m.completedOn ? null : day();
    if (!commit(() => setCompletion(read(), m.id, date), null, message, JSON.stringify(snapshot))) return;
    receipt = { id: m.id, date: m.completedOn ?? null, expected: JSON.stringify(read()) };
    message.textContent = m.title + (date ? " completed." : " reopened.");
    undo.textContent = date ? "Undo completion" : "Undo reopening";
    undo.hidden = false;
    undo.focus();
  }

  undo.onclick = () => {
    if (!receipt) return;
    const { id, date, expected } = receipt;
    if (commit(() => setCompletion(read(), id, date), null, message, expected)) {
      message.textContent = "Milestone status restored.";
      focusRow(id);
    }
  };

  function card(row, tree, snapshot, today, expanded) {
    const { milestone: m, tasks, owners } = row;
    const item = node("article", "");
    item.dataset.id = m.id;
    item.className = m.completedOn ? "complete" : m.due < today ? "late" : "";
    const body = node("div", "");
    const when = node("time", format(m.due));
    when.dateTime = m.due;
    const line = node("div", "", "milestone-date");
    line.append("Due ", when, " · ", node("strong", status(m, today)));
    body.append(line, node("h4", m.title));
    const actions = node("div", "", "guide-actions");
    const toggleButton = node("button", m.completedOn ? "Reopen" : "Mark complete");
    toggleButton.setAttribute("aria-label", toggleButton.textContent + " · " + m.title);
    toggleButton.onclick = () => toggle(m, snapshot);
    const edit = node("button", "Edit", "quiet");
    edit.setAttribute("aria-label", "Edit milestone · " + m.title);
    edit.setAttribute("aria-haspopup", "dialog");
    edit.onclick = () => open(m);
    actions.append(toggleButton, edit);
    if (tasks.length || owners.length) {
      const links = node("details", "");
      links.open = expanded.has(m.id);
      links.append(node("summary", counts(row)));
      function link(type, row, name) {
        const button = node("button", name, "quiet");
        button.onclick = () => {
          try { reveal(type, row); }
          catch { message.textContent = "Cannot open this link. Reload and check your planner."; }
        };
        links.append(button);
      }
      for (const task of tasks) link("tasks", task, (task.done ? "Done · " : "Todo · ") + tree.title(task));
      for (const e of owners) link("para", e, (archivedElement(e) ? "Archived" : e.group) + " · " + e.name);
      body.append(links);
    } else body.append(node("small", counts(row)));
    item.append(body, actions);
    return item;
  }

  function render(today, days) {
    const state = read();
    if (state === rendered && renderedDay === today) return;
    rendered = state;
    renderedDay = today;
    if (receipt && receipt.expected !== JSON.stringify(state)) {
      receipt = null;
      undo.hidden = true;
    }
    panel.hidden = review.hidden = !goalWindow(state.goal?.endDate);
    if (panel.hidden) return;
    const { rows, completed, tree } = milestoneProgress(state);
    review.hidden = !rows.length;
    const summary = rows.length ? completed + " of " + rows.length + " complete" : "No milestones yet";
    $("milestone-progress").textContent = summary;
    const expanded = new Set([...list.querySelectorAll("details[open]")].map(d => d.closest("article").dataset.id));
    list.replaceChildren(...rows.map(row => card(row, tree, state, today, expanded)));
    if (!rows.length) list.append(node("p", "Add a dated step toward your goal. You decide when it’s complete."));

    const week = new Set(days.map(d => d.date));
    const relevant = rows.filter(({ milestone: m }) => week.has(m.due) || week.has(m.completedOn));
    $("weekly-progress").textContent = rows.length ? summary + " across the goal" : summary;
    targets.replaceChildren();
    for (const row of relevant) {
      const m = row.milestone;
      const entry = node("li", m.title);
      entry.append(node("small", "Due " + format(m.due) + " · " + status(m, today) + " · " + counts(row)));
      targets.append(entry);
    }
    if (rows.length && !relevant.length) targets.append(node("li", "No milestones due or completed this week."));
  }
  return { render, reset, changedElsewhere };
}
