import { addGoal, archiveGoal, choosePrimary, editGoal, goalId, linkedTasks, setVision } from "./goals.js";
import { reviseGoal } from "./guide.js";
import { archivedElement, goalWindow } from "./milestones.js";
import { workPicker } from "./milestone-panel.js";
import { taskTree } from "./subtasks.js";

const dates = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const format = date => dates.format(new Date(date + "T12:00"));

function node(tag, text, className = "") {
  const item = document.createElement(tag);
  item.textContent = text;
  item.className = className;
  return item;
}

function button(label, action, name, className = "quiet") {
  const b = node("button", label, className);
  if (name) b.setAttribute("aria-label", label + " · " + name);
  b.onclick = action;
  return b;
}

export function goalPanel($, read, commit, reveal) {
  const dialog = $("goal-dialog"), error = $("goal-error"), save = $("goal-save");
  const picker = workPicker($, "goal"), title = $("revised"), area = $("goal-area");
  const message = $("goal-status"), undo = $("goal-undo"), add = $("goal-add");
  const primary = $("primary-goal").querySelector("h2"), others = $("other-goals");
  const archived = $("archived-goals"), vision = $("vision");
  let draft, receipt;

  function open(goal, writing = false) {
    const state = read();
    draft = { goal, writing, expected: JSON.stringify(state) };
    $("goal-heading").textContent = writing ? "My vision" : goal ? "Edit goal" : "Add a goal";
    $("goal-range").textContent = $("cycle-dates").textContent;
    $("vision-field").hidden = !writing;
    $("goal-fields").hidden = title.disabled = writing;
    vision.value = state.cycle?.vision ?? "";
    title.value = goal?.objective ?? "";
    area.value = goal?.area ?? "";
    const anchor = state.tasks.find(t => t.id === goal?.firstTaskId);
    $("goal-anchor").textContent = anchor ? "First action kept · " + anchor.action : "";
    $("goal-work").open = !!(goal?.taskIds?.length || goal?.elementIds?.length);
    if (!writing) picker.populate(state, goal);
    save.textContent = writing ? "Save vision" : goal ? "Confirm update" : "Save goal";
    save.disabled = false;
    error.textContent = "";
    dialog.showModal();
    dialog.scrollTop = 0;
    (writing ? vision : title).focus();
  }

  add.onclick = () => open();
  $("edit-goal").onclick = () => open(read().goal);
  $("edit-vision").onclick = () => open(null, true);
  $("cancel-edit").onclick = () => dialog.close();
  dialog.onclose = () => {
    if (dialog.open) return;
    draft = null;
    picker.clear();
  };
  window.addEventListener("hashchange", () => dialog.close());

  function focusGoal(id) {
    const row = [...others.children].find(r => r.dataset.id === id);
    (row?.querySelector("h3") ?? primary).focus();
  }

  $("revision").oninput = () => {
    if (!save.disabled) error.textContent = "";
  };
  $("revision").onsubmit = event => {
    event.preventDefault();
    if (!dialog.open || !draft || save.disabled) return;
    const { goal, writing, expected } = draft;
    const id = writing ? null : goal ? goalId(goal) : crypto.randomUUID();
    const saved = commit(() => {
      const current = read();
      if (writing) return setVision(current, vision.value);
      const values = { objective: title.value, area: area.value, ...picker.selection() };
      if (!goal) return addGoal(current, id, values);
      if (!current.cycle && !values.area.trim() && !values.taskIds.length && !values.elementIds.length)
        return reviseGoal(current, values.objective, goal);
      return editGoal(current, id, values);
    }, null, error, expected);
    if (!saved) return;
    dialog.close();
    message.textContent = writing ? "Vision saved." : "Goal saved.";
    if (!writing) focusGoal(id);
  };

  function reset() {
    receipt = null;
    undo.hidden = true;
    message.textContent = "";
    if (dialog.open) {
      error.textContent = "Planner changed elsewhere. Copy any edits, then cancel and reopen.";
      save.disabled = true;
    }
  }

  function prioritize(goal, expected) {
    if (!commit(() => choosePrimary(read(), goal.id), null, message, expected)) return;
    $("milestones").open = false;
    message.textContent = "Primary goal changed. Your schedule stays the same.";
    primary.focus();
  }

  function archive(goal, expected) {
    const action = !goal.archived;
    if (!commit(() => archiveGoal(read(), goal.id, action), null, message, expected)) return;
    receipt = { id: goal.id, action, expected: JSON.stringify(read()) };
    message.textContent = action ? "Goal archived. Linked work kept." : "Goal restored.";
    undo.textContent = action ? "Undo archive" : "Undo restore";
    undo.hidden = false;
    undo.focus();
  }

  undo.onclick = () => {
    if (!receipt) return;
    const { id, action, expected } = receipt;
    if (!commit(() => archiveGoal(read(), id, !action), null, message, expected)) return;
    message.textContent = "Goal status restored.";
    if (action) focusGoal(id);
    else archived.querySelector("summary").focus();
  };

  function links(goal, tree, elements) {
    const tasks = linkedTasks(goal).map(id => tree.tasks.get(id)).filter(Boolean);
    const owners = (goal.elementIds ?? []).map(id => elements.get(id));
    if (!tasks.length && !owners.length) return node("small", "No work linked yet");
    const box = node("details", "", "goal-links"), counts = [];
    if (tasks.length) counts.push(tasks.filter(t => t.done).length + " of " + tasks.length +
      (tasks.length === 1 ? " linked task done" : " linked tasks done"));
    if (owners.length) counts.push(owners.length + (owners.length === 1 ? " PARA element" : " PARA elements"));
    box.append(node("summary", counts.join(" · ")));
    function jump(type, row) {
      try { reveal(type, row); }
      catch { message.textContent = "Cannot open linked work. Reload and check your planner."; }
    }
    for (const t of tasks) box.append(button((t.done ? "Done · " : "Todo · ") +
      tree.title(t), () => jump("tasks", t)));
    for (const e of owners) box.append(button((archivedElement(e) ? "Archived" : e.group) +
      " · " + e.name, () => jump("para", e)));
    return box;
  }

  function render() {
    const state = read(), { cycle, goal } = state;
    const expected = JSON.stringify(state);
    if (receipt && receipt.expected !== expected) {
      receipt = null;
      undo.hidden = true;
    }
    if (!goal) return;
    const window = goalWindow(goal.endDate);
    const tree = taskTree(state), elements = new Map(state.elements.map(e => [e.id, e]));
    const otherGoals = cycle?.otherGoals ?? [];
    const active = otherGoals.filter(g => !g.archived);
    const history = otherGoals.filter(g => g.archived);
    $("cycle-dates").textContent = window ? format(window.start) + " – " + format(window.end)
      : "This older goal has no valid cycle dates.";
    add.hidden = $("life-vision").hidden = !window;
    $("vision-copy").textContent = cycle?.vision || "What do you want everyday life to look like in twelve weeks?";
    $("edit-vision").textContent = cycle?.vision ? "Edit vision" : "Add vision";
    $("primary-area").textContent = "Primary goal" + (goal.area ? " · " + goal.area : "");
    primary.textContent = goal.objective;
    $("primary-due").hidden = !window;
    $("primary-due").dateTime = window ? goal.endDate : "";
    $("primary-due").textContent = window ? "By " + format(goal.endDate) : "";
    $("primary-links").replaceChildren(links(goal, tree, elements));
    others.replaceChildren();
    if (!active.length && window)
      others.append(node("p", "One active goal. Add another for a different part of your life."));
    for (const g of active) {
      const row = node("article", "");
      row.dataset.id = g.id;
      const body = node("div", ""), actions = node("div", "", "guide-actions");
      const heading = node("h3", g.objective);
      heading.tabIndex = -1;
      if (g.area) body.append(node("span", g.area, "eyebrow"));
      body.append(heading, links(g, tree, elements));
      if (g.milestones?.length) body.append(node("small", g.milestones.length +
        " milestone" + (g.milestones.length === 1 ? "" : "s") + " · Make primary to manage"));
      const edit = button("Edit", () => open(g), g.objective);
      edit.setAttribute("aria-haspopup", "dialog");
      actions.append(button("Make primary", () => prioritize(g, expected), g.objective, "choose-goal"),
        edit, button("Archive", () => archive(g, expected), g.objective));
      row.append(body, actions);
      others.append(row);
    }
    archived.hidden = !history.length;
    archived.querySelector("summary").textContent = "Archived goals · " + history.length;
    archived.querySelector("div").replaceChildren(...history.map(g =>
      button("Restore · " + g.objective, () => archive(g, expected))));
  }

  return { render, reset };
}
