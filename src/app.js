import { ritualPanel } from "./ritual-panel.js";
import { milestonePanel } from "./milestone-panel.js";
import { goalPlanPanel } from "./goal-plan.js";
import { goalPanel } from "./goal-panel.js";
import { addGoal, setVision, workLabels } from "./goals.js";
import { reminderPanel } from "./reminder-panel.js";
import { reconcileReminders } from "./reminders.js";
import { taskTree } from "./subtasks.js";
import { searchPanel } from "./search-panel.js";
import { backupPanel } from "./backup-panel.js";
import { dayPanel } from "./day-panel.js";
import { lessons, guideChange, dailyLesson, cycle, saveGuide, resourceId } from "./guide.js";
import { notebook } from "./notebook.js";
import { planningPanel } from "./replan-panel.js";
import { updatePlanner } from "./storage.js";
import { calendarWorkspace } from "./calendar.js";
import { taskWorkspace } from "./tasks.js";
import {
  normalizeFocus, dailyFocusReview,
  weeklyFocusReview,
  focusDuration,
  elapsedSeconds,
  startFocus,
  finishFocus,
  activeGroups, createElement, updateElement, setArchived,
  captureElements,
  confirmGoal,
  goalElements,
  day,
  clock,
  minutes,
  fits,
  durationOK,
  schedule,
  validate,
  snapshot,
  zoneElements,
} from "./domain.js";
import { prepareReview } from "./server-proposal.js";
import { firstSlot } from "./proposal.js";
import { demoPlanner } from "./demo.js";
import { load, readCurrent, save, starterPlanner, personalKey, key, inDemo, modeKey, demoKey } from "./storage.js";

const $ = (id) => document.getElementById(id);
const message = $("message");
const switcher = $("switch-workspace");
if (inDemo === null) {
  $("workspace-name").textContent = "Workspace unavailable";
  $("workspace-error").textContent = "Allow browser storage and reload to open your planner.";
  switcher.disabled = true;
  document.querySelector("main").hidden = true;
  throw Error("Workspace unavailable");
}
if (inDemo) {
  $("focus-review").querySelector("h2").textContent = "Today’s focus review · Sample workspace";
  $("workspace-name").textContent = "Demo workspace";
  $("workspace-name").classList.add("sample");
  $("workspace-copy").textContent = "Sample planner and Focus history. Edits stay in this demo.";
  switcher.textContent = "Return to personal workspace";
  $("demo-options").hidden = false;
  $("reset-demo").onclick = () => replaceDemo("Reload today’s sample", () => demoPlanner());
  $("empty-demo").onclick = () => replaceDemo("Empty the demo", () => ({
    elements: [], tasks: [], blocks: [], notes: [], focus: { active: null, sessions: [] },
  }));

  function replaceDemo(action, build) {
    if (!confirm(action + "? This discards demo edits only. Personal data stays unchanged.")) return;
    try {
      localStorage.setItem(demoKey, JSON.stringify(build()));
      rituals.reset();
      restart();
    } catch {
      $("workspace-error").textContent = "Cannot reset demo. Check browser storage.";
    }
  }
}

function restart() {
  history.replaceState(null, "", "#/home");
  location.reload();
}

switcher.onclick = () => {
  try {
    if (inDemo) {
      // Verify the destination is readable before changing the tab marker.
      JSON.parse(localStorage.getItem(personalKey));
      sessionStorage.removeItem(modeKey);
    } else {
      const personal = localStorage.getItem(key);
      if (personal && personal !== JSON.stringify(starterPlanner()) &&
          !confirm("Open the separate demo workspace? Saved personal data stays here. Unsaved drafts will close.")) return;
      const existing = localStorage.getItem(demoKey);
      if (existing === null) localStorage.setItem(demoKey, JSON.stringify(demoPlanner()));
      else JSON.parse(existing);
      try {
        sessionStorage.setItem(modeKey, "demo");
      } catch (error) {
        if (existing === null) localStorage.removeItem(demoKey);
        throw error;
      }
    }
    restart();
  } catch {
    $("workspace-error").textContent = "Cannot open workspace. Check browser storage.";
  }
};

let state;
try {
  state = load(localStorage, !inDemo);
} catch {
  $("home").replaceChildren("Cannot open planner. Check browser storage.");
  throw Error($("home").textContent);
}

const label = (e) => e.group + " · " + e.name;

$("view").value = day();
const dateLabel = new Intl.DateTimeFormat("en", {
  weekday: "short", month: "short", day: "numeric",
});

function row(container, title, detail) {
  const box = document.createElement("div");
  box.className = "row";
  const copy = document.createElement("div");
  copy.textContent = title;
  const note = document.createElement("small");
  note.textContent = detail;
  copy.append(note);
  box.append(copy);
  $(container).append(box);
  return box;
}

let lastSeries;
const seriesMessage = $("series-message");
$("series-dismiss").onclick = () => {
  $("series-result").hidden = true;
  $("show-undo").hidden = !lastSeries;
};
$("show-undo").onclick = () => {
  $("series-result").hidden = false;
  $("show-undo").hidden = true;
  $("series-undo").focus();
};
$("series-undo").onclick = () => {
  const { before, after } = lastSeries;
  // A finished Focus session is still real work. Keep its journal entry.
  if (commit(() => {
    const restored = before.tasks.find((t, i) => !t.done && state.tasks[i].done);
    for (const b of before.blocks.filter(b => b.taskId === restored.id)) {
      if (!fits(schedule(before, b.date, restored.id), b.start, restored.duration))
        throw Error("Cannot restore this occurrence over another Calendar block.");
    }
    return { ...state, tasks: before.tasks, blocks: before.blocks };
  }, null, seriesMessage, after)) {
    lastSeries = null;
    $("series-undo").hidden = true;
    seriesMessage.textContent = "Task restored. Focus history kept.";
  }
};

function commit(change, date, feedback = message, expected) {
  try {
    const raw = readCurrent();
    state = load(localStorage, false);
    if (expected && JSON.stringify(state) !== expected)
      throw Error("Planner changed. Review the latest tasks before continuing.");
    const before = state;
    let updated = reconcileReminders(before, change());
    const completed = before.tasks.find((t, i) => t.repeat && !t.done &&
      updated.tasks[i]?.id === t.id && updated.tasks[i].done);
    if (readCurrent() !== raw) throw Error("Planner changed. Try again.");
    if (JSON.stringify(updated) !== JSON.stringify(before)) {
      // Keep the original journal (including legacy fields) on unrelated edits.
      const saved = { ...updated };
      if (updated.focus === before.focus) saved.focus = JSON.parse(raw).focus;
      if (saved.focus === undefined) {
        // Legacy loads append focus after all persisted keys, including new tags.
        // Match that order on the next stale check without migrating the journal.
        delete saved.focus;
        updated = { ...saved, focus: before.focus };
      }
      save(saved);
      invalidateBackup();
    }
    state = updated;
    if (date) $("view").value = date;
    if (feedback !== seriesMessage || !lastSeries) feedback.textContent = "";
    if (completed) {
      lastSeries = { before, after: JSON.stringify(state) };
      const next = state.tasks.find(t => t.previousId === completed.id);
      seriesMessage.textContent = next ? "Next due " + next.deadline + " · " +
        (next.planWarning ? next.planWarning + ". Unscheduled. Edit in Todo to plan." :
          state.blocks.some(b => b.taskId === next.id) ? "Calendar time reserved" : "Unscheduled")
        : "Series complete. History is in Todo → Done.";
      $("show-undo").hidden = true;
      $("series-result").hidden = $("series-undo").hidden = false;
      $("series-result").scrollIntoView({ block: "nearest" });
    }
    render();
    return true;
  } catch (error) {
    feedback.textContent =
      error.name === "Error"
        ? error.message
        : "Cannot save. Check browser storage.";
    render();
    return false;
  }
}

const nameForTask = (t, tree = taskTree(state)) => tree.title(t) + (t.example ? " · Example" : "");

$("review-week").onclick = () => {
  visitSection("review");
  $("focus-review").hidden = false;
  $("weekly-review").open = true;
  $("weekly-review").querySelector("summary").focus();
};

function changeGuide(patch) {
  return commit(() => guideChange(state, patch), null, $("guide-error"));
}
function visit(index) {
  if (changeGuide({ index, open: true })) $("lesson-title").focus();
}
const chapters = lessons.map(([topic], index) => {
  const button = document.createElement("button");
  button.onclick = () => visit(index);
  $("chapters").append(button);
  return button;
});
$("pause").onclick = () => {
  if (changeGuide({ open: false })) $("begin").focus();
};
$("learned").onclick = () => {
  const { index, done } = state.guide;
  const updated = done.includes(index) ? done.filter(i => i !== index) : [...done, index];
  changeGuide({ done: updated });
};
$("create-guide").onclick = () => {
  if (commit(() => saveGuide(state), null, $("guide-error"))) $("saved-guide").focus();
};
$("try").onclick = () => {
  switch (state.guide.index) {
    case 0:
      if (state.goal) $("edit-goal").click();
      else if (!$("reopen").hidden) $("reopen").click();
      else $("objective").focus();
      break;
    case 1: location.hash = "#/tasks"; break;
    case 2: case 4: location.hash = "#/para"; break;
    case 3: $("quick-capture").click(); break;
    case 5: $("hub-calendar").click(); break;
    case 6: $("review-week").click(); break;
  }
};

function renderGuide(now) {
  const guide = state.guide;
  $("cycle").textContent = cycle(state.goal?.endDate, now);
  $("setup").hidden = Boolean(guide?.open && guide.index !== 0);
  $("choose-outcome").hidden = $("setup").hidden;
  $("invitation").hidden = Boolean(guide?.open);
  $("guide").hidden = !guide?.open;
  if (!guide?.open) {
    const fresh = !guide && !state.goal && !state.onboarding;
    $("invitation").classList.toggle("fresh", fresh);
    $("welcome").textContent = fresh ? "Start small. Make it yours." : "";
    $("invitation-copy").textContent = guide ? "Continue with “" + lessons[guide.index][1] + "”"
      : fresh ? "From a first idea to a weekly rhythm. Try one short lesson a day, or explore all seven at your own pace."
      : "Seven short lessons to help you plan, focus and reflect.";
    $("begin").textContent = guide ? "Resume guide" : "Start guide →";
    $("begin").onclick = () => visit(guide?.index ?? 0);
    return;
  }
  const { index, done, started, saved } = guide;
  const today = dailyLesson(started, now);
  const [, title, body, practice, action] = lessons[index];
  $("guide-count").textContent = "Field guide · " + done.length + " of 7 marked done";
  chapters.forEach((button, i) => {
    const text = (done.includes(i) ? "✓ " : (i + 1) + " ") + lessons[i][0];
    if (button.textContent !== text) button.textContent = text;
    button.setAttribute("aria-pressed", i === index);
    button.classList.toggle("suggested", i === today && !done.includes(i));
  });
  $("lesson-day").hidden = today === null || done.includes(today);
  if (!$("lesson-day").hidden) {
    $("lesson-day").textContent = "Today’s suggestion · " + lessons[today][0];
    $("lesson-day").onclick = () => visit(today);
  }
  $("lesson-title").textContent = title;
  $("lesson-body").textContent = body;
  $("practice").textContent = practice;
  $("sample").hidden = index !== 4;
  $("focus-link").hidden = index !== 5;
  $("try").textContent = index === 0 && state.goal ? "Revisit my goal" : action;
  $("learned").textContent = done.includes(index) ? "✓ Done · Undo" : "Mark lesson done";
  $("save-guide").hidden = Boolean(saved);
  $("saved-guide").hidden = !saved;
  const resource = state.elements.find(e => e.id === resourceId);
  $("saved-guide").textContent = "Guide saved · " + (resource?.archived ? "View archives" : "View PARA");
}

let reopened = false;
function applyOpening(slot) {
  $("opening").hidden = true;
  $("goal-message").textContent = "";
  $("first-date").value = slot?.date ?? "";
  $("first-start").value = slot ? clock(slot.start) : "";
}

function suggestFirst() {
  applyOpening(firstSlot(state, Number($("first-duration").value), new Date()));
}

function populateElements(preferred = "studio", preserveDraft = false) {
  const active = goalElements(state);
  const select = $("first-element");
  select.replaceChildren(...active.map((e) => new Option(label(e), e.id)));
  select.value = active.find((e) => e.id === preferred)?.id ?? active[0]?.id ?? "";
  $("onboarding").querySelector("button").disabled = !active.length;
  if (preserveDraft && active.length && select.value !== preferred) {
    select.prepend(new Option("Choose an element", ""));
    select.value = "";
    $("element-note").textContent = "The previous choice is unavailable. Choose an active element.";
    return;
  }
  $("element-note").textContent = !active.length ? "No active PARA element is available."
    : select.value !== preferred ? "Using " + active[0].name + " because the previous choice is unavailable." : "";
}

function renderGoal() {
  const confirmed = Boolean(state.goal);
  const dismissed = !confirmed && state.onboarding === "dismissed" && !reopened;
  $("reopen").hidden = !dismissed;
  $("goal-summary").hidden = $("cycle-summary").hidden = !confirmed;
  $("no-goal").hidden = confirmed;
  const form = $("onboarding");
  if (confirmed || dismissed) {
    form.hidden = true;
    form.reset();
  } else if (form.hidden) {
    form.hidden = false;
    populateElements();
    suggestFirst();
  }
  cyclePanel.render();
}

$("goal-only").onclick = () => {
  const objective = $("objective").value, vision = $("first-vision").value;
  if (!objective.trim()) {
    $("goal-message").textContent = "Enter a measurable goal.";
    return $("objective").focus();
  }
  if (commit(() => addGoal(state, crypto.randomUUID(), {
    objective, vision, area: $("first-area").value, taskIds: [], elementIds: [],
  }), null, $("goal-message"), JSON.stringify(state))) $("see-plan").focus();
};

$("first-element").onchange = () => { $("element-note").textContent = ""; };
$("first-duration").oninput = suggestFirst;
$("reopen").onclick = (event) => {
  event.preventDefault();
  reopened = true;
  renderGoal();
  $("objective").focus();
};
$("choose-outcome").onclick = () => $("reopen").click();
$("skip").onclick = () => {
  reopened = false;
  commit(() => {
    return state.onboarding === "confirmed" ? state : { ...state, onboarding: "dismissed" };
  }, null, $("goal-message"));
};
$("onboarding").onsubmit = (event) => {
  event.preventDefault();
  if ($("onboarding").hidden) return;
  const proposal = {
    action: $("first-action").value,
    elementId: $("first-element").value,
    duration: Number($("first-duration").value),
    slot: { date: $("first-date").value, start: minutes($("first-start").value) },
  };
  $("opening").hidden = true;
  const saved = commit(() => {
    const next = confirmGoal(state, $("objective").value, proposal, crypto.randomUUID());
    const vision = $("first-vision").value.trim();
    const area = $("first-area").value.trim();
    if (!vision && !area) return next;
    const updated = setVision(next, vision);
    return { ...updated, goal: { ...updated.goal, area } };
  }, proposal.slot.date, $("goal-message"));
  if (saved) $("see-plan").focus();
  if (!saved && !$("onboarding").hidden) {
    populateElements(proposal.elementId, true);
    if (!goalElements(state).length) return;
    const slot = firstSlot(state, proposal.duration, new Date());
    $("opening").hidden = !slot;
    if (slot) {
      $("opening").textContent = "Use " + slot.date + " at " + clock(slot.start);
      $("opening").onclick = () => applyOpening(slot);
    }
  }
};

function startButton(container, task) {
  const button = document.createElement("button");
  button.textContent = container === $("next-focus") ? "Start focus session" : "Start focus";
  const opened = state;
  button.disabled = Boolean(state.focus.active);
  button.onclick = () => {
    const feedback = $("tasks").hidden ? $("focus-message") : message;
    if (commit(() => startFocus(state, task.id), null, feedback, JSON.stringify(opened))) {
      if ($("home").hidden) location.hash = "#/home";
      else $("focus-title").focus();
    }
  };
  container.append(button);
}

function updateTimer() {
  const active = state.focus.active;
  if (!active || $("home").hidden) return;
  const seconds = elapsedSeconds(active);
  const format = n => Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
  const extra = seconds - active.plannedMinutes * 60;
  $("focus-time").textContent = format(seconds) + " elapsed · " +
    active.plannedMinutes + " min planned" + (extra >= 0 ? " · Overrun +" + format(extra) : "");
}

function renderFocus() {
  const active = state.focus.active;
  $("focus-panel").hidden = $("back-focus").hidden = !active;
  if (!active) return;
  const task = state.tasks.find(t => t.id === active.taskId);
  $("focus-title").textContent = "Focusing on " + (task ? taskTree(state).title(task) : "Unavailable task");
  updateTimer();
  const snapshot = JSON.stringify(state);
  for (const button of $("focus-panel").querySelectorAll("button")) {
    button.onclick = () => {
      if (commit(() => {
        if ((task?.repeat || task?.parentId || taskTree(state).children.has(active.taskId) ||
             state.tasks.find(t => t.id === active.taskId)?.repeat) &&
            JSON.stringify(state) !== snapshot) throw Error("Planner changed. Review before finishing.");
        return finishFocus(state, active.id, button.dataset.outcome);
      }, null, $("focus-message")))
        $("home").querySelector("h1").focus();
    };
  }
}

setInterval(updateTimer, 1000);

function focusSummary({ counts, totalSeconds }) {
  return focusDuration(totalSeconds) + " total · " + counts.completed + " completed · " +
    counts.deferred + " deferred · " + counts.abandoned + " abandoned";
}


function renderFocusReview() {
  const now = new Date();
  const week = weeklyFocusReview(state, now);
  milestones.render(day(now), week.days);
  $("weekly-empty").hidden = Object.values(week.counts).some(Boolean);
  $("weekly-total").textContent = focusSummary(week);
  $("weekly-days").replaceChildren(...week.days.map(entry => {
    const item = document.createElement("li");
    const date = document.createElement("time");
    date.dateTime = entry.date;
    date.textContent = dateLabel.format(new Date(entry.date + "T12:00"));
    const summary = document.createElement("span");
    summary.textContent = focusSummary(entry);
    item.append(date, summary);
    return item;
  }));

  const daily = dailyFocusReview(state, now);
  const { rows } = daily;
  $("focus-total").textContent = rows.length
    ? focusSummary(daily)
    : "No focus sessions finished today yet.";
  $("focus-history").replaceChildren(...rows.map(row => {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = row.title;
    const details = document.createElement("span");
    const label = row.outcome[0].toUpperCase() + row.outcome.slice(1);
    details.textContent = label + " · " + focusDuration(row.actualSeconds) + " · " + row.time;
    item.append(title, details);
    return item;
  }));
}

const workspace = taskWorkspace(() => state, commit, startButton);

const calendar = calendarWorkspace(() => state, workspace.open, applyUpdate);

const reminders = reminderPanel($, applyUpdate);
function revealWork(type, row) {
  if (type === "para" && !editor.hidden) {
    visitSection("para");
    return spotlight($("edit-name"));
  }
  reveal({ type, row }, readCurrent());
}
const milestones = milestonePanel($, () => state, commit, revealWork);
const goalPlan = goalPlanPanel($, () => state, revealWork, refreshPlanner);
const cyclePanel = goalPanel($, () => state, commit, revealWork);

function render() {
  reminders.refresh();
  renderFocus();
  refreshChoices();
  renderGoal();
  renderCatalog();
  workspace.render();
  calendar.render();
  renderSnapshot();
  renderFocusReview();
}

function actionTime(block) {
  return (block.today ? "" : block.date + " · ") + clock(block.start);
}

function renderHub(now) {
  const today = day(now);
  const blocks = schedule(state, today);
  const tree = taskTree(state);
  const remaining = state.tasks.filter(task => !task.done && !tree.archived(task)).length;
  const active = captureElements(state).length;
  $("today-date").dateTime = today;
  $("today-date").textContent = now.toLocaleDateString("en", {
    weekday: "long", month: "long", day: "numeric",
  });
  $("hub-tasks").querySelector("span").textContent = remaining
    ? remaining + (remaining === 1 ? " open task" : " open tasks") : "All clear";
  $("hub-calendar").querySelector("span").textContent = blocks.length
    ? blocks.length + (blocks.length === 1 ? " block today" : " blocks today") : "No blocks today";
  $("hub-para").querySelector("span").textContent = active
    ? active + (active === 1 ? " active element" : " active elements") : "Add an element";
}

$("hub-calendar").onclick = () => calendar.jump(day());
function renderSnapshot() {
  const now = new Date();
  renderHub(now);
  renderGuide(now);
  goalPlan.refresh(now);
  const { next, following } = snapshot(state, now);
  $("next").replaceChildren();
  $("next-focus").replaceChildren();
  if (next) {
    row("next", (next.ongoing ? "In progress · " : "") + nameForTask(next.task), actionTime(next));
    startButton($("next-focus"), next.task);
  } else {
    $("next").textContent = "No upcoming action";
  }
  $("then").hidden = !following;
  $("then").replaceChildren();
  if (following) row("then", "Then · " + nameForTask(following.task), actionTime(following));
}

const editor = $("editor");
let editing = null;
for (const group of activeGroups) $("edit-group").add(new Option(group, group));

function refreshChoices() {
  const select = $("element");
  const selected = select.value;
  select.replaceChildren(new Option("Choose an element", ""),
    ...captureElements(state).map((e) => new Option(label(e), e.id)));
  select.value = selected;
  if (selected && !select.value && !$("review").hidden) {
    select.value = "";
    message.textContent = "That element is unavailable. Choose another active element.";
  }
  if (!$("onboarding").hidden) populateElements($("first-element").value, true);
}

function openEditor(element) {
  editing = element;
  $("catalog-status").textContent = "";
  $("edit-error").textContent = "";
  $("edit-title").textContent = element ? "Manage element" : "New element";
  $("edit-name").value = element?.name ?? "";
  $("edit-group").value = element?.group ?? "Projects";
  $("archive-element").hidden = !element;
  $("add-element").disabled = true;
  $("catalog-tools").hidden = true;
  $("para").inert = true;
  editor.hidden = false;
  $("edit-name").focus();
}

function closeEditor(id) {
  editor.hidden = true;
  editing = null;
  $("add-element").disabled = false;
  $("catalog-tools").hidden = false;
  $("para").inert = false;
  const target = Array.from($("para").querySelectorAll("button")).find((b) => b.value === id);
  (target ?? $("add-element")).focus();
}

$("add-element").onclick = () => openEditor(null);
$("close-editor").onclick = () => closeEditor(editing?.id);
editor.onkeydown = (event) => {
  if (event.key === "Escape") closeEditor(editing?.id);
};
editor.onsubmit = (event) => {
  event.preventDefault();
  if (editor.hidden) return;
  const id = editing?.id ?? crypto.randomUUID();
  const change = editing ? updateElement : createElement;
  const name = $("edit-name").value;
  const group = $("edit-group").value;
  if (commit(() => change(state, id, name, group), null, $("edit-error"))) {
    clearFilters();
    closeEditor(id);
    $("catalog-status").textContent = name.trim() + " saved in " + group + ".";
  } else $("edit-name").focus();
};

function archive(element, archived) {
  const feedback = archived ? $("edit-error") : $("catalog-status");
  const children = state.tasks.filter(t => t.elementId === element.id && t.parentId);
  if (archived && children.length && !confirm("Archive this PARA element? " + children.length +
      " subtasks stay linked to their parents. Todo, Calendar and Focus history stay in place. Restore in Archives.")) return;
  if (commit(() => setArchived(state, element.id, archived), null, feedback, JSON.stringify(state))) {
    closeEditor(element.id);
    $("catalog-status").textContent = element.name + (archived ? " archived." : " restored.");
  }
}
$("archive-element").onclick = () => {
  if (editing) archive(editing, true);
};

const groupHints = {
  Projects: "Outcomes you’re working toward",
  Areas: "Ongoing responsibilities",
  Resources: "Topics and materials to revisit",
  Archives: "Inactive elements and their task history",
};

function linkedWork(element, tasks, expanded, tree) {
  const details = document.createElement("details");
  details.dataset.element = element.id;
  details.open = expanded.has(element.id);
  const summary = document.createElement("summary");
  const done = tasks.filter((task) => task.done).length;
  summary.textContent = done + " of " + tasks.length + (tasks.length === 1 ? " task done" : " tasks done");
  const list = document.createElement("ul");
  for (const task of tasks) {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = nameForTask(task, tree);
    const block = state.blocks.find((b) => b.taskId === task.id);
    const context = document.createElement(block ? "a" : "span");
    const status = task.done ? "Done" : "Open";
    if (block) {
      context.href = "#/calendar";
      context.textContent = status + " · " + block.date + " · " + clock(block.start);
      context.setAttribute("aria-label", context.textContent + " · View " + task.action + " in Calendar");
      context.onclick = () => calendar.jump(block.date);
    } else {
      context.textContent = status + " · Unscheduled";
    }
    item.append(title, context);
    list.append(item);
  }
  details.append(summary, list);
  return details;
}

function applyUpdate(change) {
  state = updatePlanner(change);
  invalidateBackup();
  render();
}
const book = notebook($, () => state, applyUpdate);
planningPanel($, () => load(localStorage, false), applyUpdate);
const clearDayPlan = dayPanel($, () => load(localStorage, false), applyUpdate);
const search = $("find-element");
const linkedOnly = $("linked-only");
search.oninput = renderCatalog;
linkedOnly.onchange = renderCatalog;

function clearFilters() {
  if (search.value || linkedOnly.checked) {
    search.value = "";
    linkedOnly.checked = false;
    renderCatalog();
  }
}

function renderCatalog() {
  const expanded = new Set(Array.from($("para").querySelectorAll("details[open]"),
    (details) => details.dataset.element));
  const links = new Map(), tree = taskTree(state);
  const goals = workLabels(state, "elementIds");
  for (const task of state.tasks) {
    if (!links.has(task.elementId)) links.set(task.elementId, []);
    links.get(task.elementId).push(task);
  }
  const query = search.value.trim().toLowerCase();
  const filtered = query || linkedOnly.checked;
  const hits = book.search(query, linkedOnly.checked ? links : null);
  let matches = 0;
  $("para").replaceChildren();
  const active = captureElements(state).length;
  $("catalog-total").textContent = active + " active · " + zoneElements(state, "Archives").length + " archived";
  for (const group of [...activeGroups, "Archives"]) {
    const archived = group === "Archives";
    const items = zoneElements(state, group).filter((e) =>
      (!query || String(e.name).toLowerCase().includes(query) || hits.has(e.id)) &&
      (!linkedOnly.checked || links.has(e.id)));
    matches += items.length;
    if (filtered && !items.length) continue;
    const card = document.createElement("article");
    const title = document.createElement("h3");
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const symbol = document.createElementNS(icon.namespaceURI, "use");
    symbol.setAttribute("href", "#" + group);
    icon.append(symbol);
    const count = document.createElement("span");
    count.textContent = String(items.length);
    title.append(icon, group + " ", count);
    const hint = document.createElement("p");
    hint.textContent = groupHints[group];
    card.append(title, hint);
    for (const element of items) {
      const row = document.createElement("section");
      const name = document.createElement("div");
      name.textContent = element.name;
      for (const title of goals.get(element.id) ?? []) {
        const link = document.createElement("small");
        link.className = "milestone-tag";
        link.textContent = title;
        name.append(link);
      }
      const tasks = links.get(element.id) ?? [];
      const legacy = !activeGroups.includes(element.group);
      row.append(name);
      if (archived || !tasks.length) {
        const meta = document.createElement("span");
        const origin = legacy ? "Legacy · No original group" : element.group;
        meta.textContent = archived ? origin : "No tasks";
        row.append(meta);
      }
      if (tasks.length) row.append(linkedWork(element, tasks, expanded, tree));
      if (!legacy) {
        const button = document.createElement("button");
        button.value = element.id;
        button.textContent = archived ? "Restore" : "Manage";
        button.setAttribute("aria-label", button.textContent + " " + element.name);
        button.onclick = () => archived ? archive(element, false) : openEditor(element);
        row.append(button);
      }
      row.append(book.link(element));
      card.append(row);
    }
    if (!items.length) {
      const empty = document.createElement("small");
      empty.textContent = "No items yet";
      card.append(empty);
    }
    $("para").append(card);
  }
  $("matches").textContent = !filtered ? "" : matches
    ? matches + (matches === 1 ? " match" : " matches")
    : "No matches. Clear the search or turn off With tasks.";

}
render();
window.addEventListener("storage", (event) => {
  if (event.key !== key && event.key !== null) return;
  refreshPlanner();
  if (!$("rituals").hidden) rituals.enter();
});

function refreshPlanner() {
  invalidateBackup();
  milestones.changedElsewhere();
  cyclePanel.reset();
  try {
    state = load(localStorage, false);
    render();
    book.refresh();
  } catch {
    goalPlan.unavailable();
    $("catalog-status").textContent = "Cannot refresh planner. Check browser storage.";
  }
}

const rituals = ritualPanel($, revealWork, quickCapture, refreshPlanner);
const sections = new Map([
  ["#/review", $("rituals")],
  ["#/home", $("home")],
  ["#/tasks", $("tasks")],
  ["#/calendar", $("day")],
  ["#/para", $("catalog")],
]);

function navigate(focus) {
  if ($("book").open && !book.close()) {
    history.replaceState(null, "", "#/para");
    return;
  }
  const route = sections.has(location.hash) ? location.hash : "#/home";
  for (const [hash, section] of sections) section.hidden = hash !== route;
  if (route === "#/review") rituals.enter();
  if (route === "#/calendar") calendar.render();
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === route) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  $("task-dialog").close();
  const heading = sections.get(route).querySelector("h1");
  document.title = heading.textContent + " · Sophia";
  updateTimer();
  if (focus && route === "#/home" && state.focus.active) $("focus-title").focus();
  else if (focus) heading.focus({ preventScroll: true });
  if (focus) window.scrollTo(0, 0);
}
navigate(false);
window.addEventListener("hashchange", () => navigate(true));

// Update the route synchronously so a later hashchange cannot steal focus
// from the destination or close a newly opened notebook.
function visitSection(name) {
  const hash = "#/" + name;
  if (location.hash === hash) return;
  history.pushState(null, "", hash);
  navigate(false);
}

function spotlight(target) {
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "center" });
}

function reveal({ type, row, owner }, saved) {
  // A change from another tab can be visible in storage before its event.
  const current = JSON.parse(saved);
  current.focus = normalizeFocus(current.focus);
  if (JSON.stringify(state) !== JSON.stringify(current)) {
    state = current;
    render();
  }
  visitSection(type === "notes" ? "para" : type);
  if (type === "tasks") return spotlight(workspace.reveal(row.id));
  if (type === "calendar") return spotlight(calendar.reveal(row));
  clearFilters();
  if (type === "notes") return book.open(owner, row);
  const link = [...$("para").querySelectorAll(".open-book")].find(b => b.dataset.owner === row.id);
  const section = link.closest("section");
  section.tabIndex = -1;
  section.setAttribute("aria-label", row.name);
  spotlight(section);
}

function quickCapture() {
  visitSection("tasks");
  $("assistant").open = true;
  if (!$("review").hidden) return spotlight($("action"));
  if (!$("raw").value) $("mode").value = "offline";
  spotlight($("raw"));
}
searchPanel($, reveal, quickCapture);

// Refresh only the read-only sections when a scheduled start passes.
function refreshAtMinute() {
  setTimeout(() => {
    workspace.refreshDay();
    calendar.tick();
    rituals.tick();
    renderSnapshot();
    renderFocusReview();
    refreshAtMinute();
  }, 60000 - Date.now() % 60000);
}
refreshAtMinute();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    updateTimer();
    workspace.refreshDay();
    calendar.tick();
    rituals.tick();
    renderSnapshot();
    renderFocusReview();
  }
});

const explanations = {
  empty: "Create or restore a PARA element before saving.",
  changed: "Your planner changed while preparing this suggestion.",
  unavailable: "Cannot refresh planner. Check browser storage.",
  "ai-unconfigured": "AI is not configured.",
  "provider-failed": "Could not get a usable proposal.",
  "no-slot": "No free slot was found today or tomorrow.",
};

let reviewCatalog;
const catalogSnapshot = () => JSON.stringify(captureElements(state).map(e => [e.id, e.name, e.group]));
let needsSlot = false;
function updateValidation() {
  const date = $("date").value;
  const duration = Number($("duration").value);
  const start = minutes($("start").value);
  $("review").querySelector("button").disabled = !date || !Number.isInteger(start) ||
    (needsSlot && (!durationOK(duration) || !fits(schedule(state, date), start, duration)));
}

function suggest(slot) {
  $("date").value = slot?.date ?? "";
  $("start").value = slot ? clock(slot.start) : "";
  updateValidation();
  $("hint").textContent = !slot
    ? "No suggestion. Check duration or choose a free date and time."
    : (slot.date === day() ? "Today" : "Tomorrow") +
      " · First opening within 08:00–20:00.";
}
$("duration").oninput = () =>
  suggest(firstSlot(state, Number($("duration").value), new Date()));
for (const id of ["date", "start"])
  $(id).oninput = () => {
    updateValidation();
    $("hint").textContent = "Manual time · 08:00–20:00";
  };
let revision = 0;
$("mode").onchange = $("cancel").onclick = $("raw").oninput = () => {
  revision++;
  $("review").hidden = true;
  message.textContent = "";
};
$("capture").onsubmit = async (event) => {
  event.preventDefault();
  const raw = $("raw").value;
  const mode = $("mode").value;
  const current = ++revision;
  $("review").hidden = true;
  message.textContent = "";
  if (mode !== "manual") message.textContent = "Preparing proposal…";
  let draft = null, reasons = [];
  try {
    const snapshot = load(localStorage, false);
    const result = await prepareReview(mode, {
      raw, state: snapshot, now: new Date().toISOString(),
    });
    if (current !== revision) return;
    state = load(localStorage, false);
    refreshChoices();
    if (!captureElements(state).length) reasons = ["empty"];
    else if (JSON.stringify(snapshot) !== JSON.stringify(state)) reasons = ["changed"];
    else ({ draft, reasons } = result);
  } catch {
    reasons = ["unavailable"];
  }
  if (current !== revision) return;
  reviewCatalog = draft ? catalogSnapshot() : null;
  $("due").value = $("priority").value = "";
  needsSlot = reasons.includes("no-slot");
  message.textContent = reasons.length ?
    reasons.map((reason) => explanations[reason]).join(" ") +
    " Complete the details manually." : "";
  $("review-title").textContent = draft ? "Review proposal" : "Manual entry";
  $("action").value = draft?.action ?? raw;
  $("element").value = draft?.elementId ?? "";
  $("duration").value = draft?.duration ?? "";
  suggest(draft?.slot);
  $("review").hidden = false;
};
$("review").onsubmit = (event) => {
  event.preventDefault();
  const slot = { date: $("date").value, start: minutes($("start").value) };
  const proposal = {
    elementId: $("element").value,
    action: $("action").value,
    deadline: $("due").value,
    priority: $("priority").value,
    duration: Number($("duration").value),
    slot,
  };
  if (commit(() => {
    if (reviewCatalog && reviewCatalog !== catalogSnapshot()) {
      reviewCatalog = null;
      $("review-title").textContent = "Manual entry";
      $("element").value = "";
      $("action").value = $("raw").value;
      throw Error("PARA changed. Check active elements and complete the details manually.");
    }
    return validate(state, proposal, crypto.randomUUID());
  }, slot.date)) {
    $("review").hidden = true;
    $("raw").value = "";
  }
};

// A replacement invalidates proposals, drafts and undo controls tied to the
// old records, even if a restored planner happens to use the same IDs.
const invalidateBackup = backupPanel($, saved => {
  reminders.disable();
  milestones.reset();
  state = saved;
  workspace.reset(false);
  workspace.clearReceipt();
  lastSeries = null;
  $("show-undo").hidden = $("series-result").hidden = $("adjust-undo").hidden = true;
  $("adjust-status").textContent = "";
  $("replan").open = false;
  $("replan-receipt").hidden = true;
  clearDayPlan();
  rituals.reset();
  $("cancel").click();
  $("raw").value = "";
  $("goal-dialog").close();
  cyclePanel.reset();
  reopened = false;
  $("onboarding").reset();
  $("onboarding").hidden = true;
  if (!editor.hidden) closeEditor();
  clearFilters();
  render();
});
