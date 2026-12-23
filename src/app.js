import {
  dailyFocusReview,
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
  weekOf,
  move,
  toggle,
  snapshot,
  zoneElements,
} from "./domain.js";
import { prepareReview } from "./server-proposal.js";
import { firstSlot } from "./proposal.js";
import { load, save } from "./storage.js";

const $ = (id) => document.getElementById(id);
const message = $("message");
let state;
try {
  state = load();
} catch {
  $("home").replaceChildren("Cannot open planner. Check browser storage.");
  throw Error($("home").textContent);
}

const label = (e) => e.group + " · " + e.name;

$("view").value = day();
const dateLabel = new Intl.DateTimeFormat("en", {
  weekday: "short", month: "short", day: "numeric",
});

function selectDate(date) {
  $("view").value = date || day();
  $("calendar-message").textContent = "";
  renderCalendar();
}

$("view").onchange = () => selectDate($("view").value);
for (const [id, offset] of [["previous-week", -7], ["next-week", 7]]) {
  $(id).onclick = () => selectDate(day(new Date($("view").value + "T12:00"), offset));
}

function dayButton({ date, blocks }, selected, today) {
  const button = document.createElement("button");
  button.setAttribute("aria-pressed", String(date === selected));
  button.textContent = dateLabel.format(new Date(date + "T12:00"));
  if (date === today) {
    button.setAttribute("aria-current", "date");
    button.append(" · Today");
  }
  if (!blocks.length) {
    const empty = document.createElement("small");
    empty.textContent = "No blocks";
    button.append(empty);
  }
  for (const { task, start } of blocks) {
    const item = document.createElement("span");
    const time = document.createElement("small");
    time.textContent = clock(start) + "–" + clock(start + task.duration);
    item.append(time, nameForTask(task) + (task.done ? " · Done" : ""));
    button.append(item);
  }
  button.onclick = () => {
    selectDate(date);
    $("week").querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  };
  return button;
}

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

function commit(change, date, feedback = message) {
  try {
    state = load(localStorage, false);
    state = save(change());
    if (date) $("view").value = date;
    feedback.textContent = "";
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

const nameForTask = (t) => t.action + (t.example ? " · Example" : "");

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
  const confirmed = state.onboarding === "confirmed";
  const dismissed = state.onboarding === "dismissed" && !reopened;
  $("reopen").hidden = !dismissed;
  $("goal-summary").hidden = !confirmed;
  const form = $("onboarding");
  if (confirmed || dismissed) {
    form.hidden = true;
    form.reset();
  } else if (form.hidden) {
    form.hidden = false;
    populateElements();
    suggestFirst();
  }
  if (confirmed) {
    const { objective, endDate } = state.goal;
    $("goal-summary").querySelector("h2").textContent = objective + " · By " + endDate;
  }
}

$("first-element").onchange = () => { $("element-note").textContent = ""; };
$("first-duration").oninput = suggestFirst;
$("reopen").onclick = (event) => {
  event.preventDefault();
  reopened = true;
  renderGoal();
  $("objective").focus();
};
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
    return confirmGoal(state, $("objective").value, proposal, crypto.randomUUID());
  }, proposal.slot.date, $("goal-message"));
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
  button.textContent = "Start focus";
  button.disabled = Boolean(state.focus.active);
  button.onclick = () => {
    const feedback = $("tasks").hidden ? $("focus-message") : message;
    if (commit(() => startFocus(state, task.id), null, feedback)) {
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
  $("focus-title").textContent = "Focusing on " + (task?.action || "Unavailable task");
  updateTimer();
  for (const button of $("focus-panel").querySelectorAll("button")) {
    button.onclick = () => {
      if (commit(() => finishFocus(state, active.id, button.dataset.outcome), null, $("focus-message")))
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

function render() {
  renderFocus();
  refreshChoices();
  renderGoal();
  renderCatalog();
  $("todo").replaceChildren();
  for (const t of [...state.tasks].reverse()) {
    const b = state.blocks.find((b) => b.taskId === t.id);
    const box = row(
      "todo",
      nameForTask(t),
      (state.elements.find((e) => e?.id === t.elementId)?.name || "Unknown element") +
        " · " +
        b.date +
        " · " +
        clock(b.start),
    );
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = t.done;
    check.setAttribute("aria-label", "Complete " + t.action);
    check.onchange = () => commit(() => toggle(state, t.id));
    box.prepend(check);
    if (!t.done) startButton(box, t);
  }
  renderCalendar();
  renderSnapshot();
  renderFocusReview();
}

function renderCalendar() {
  const selected = $("view").value || day();
  $("view").value = selected;
  const today = day();
  const week = weekOf(state, selected);
  $("week").replaceChildren(...week.map((entry) => dayButton(entry, selected, today)));
  $("selected-day").textContent = "Schedule for " + selected;
  $("calendar").replaceChildren();
  for (const { task, start } of week.find((entry) => entry.date === selected).blocks) {
    const box = row(
      "calendar",
      nameForTask(task),
      "Until " + clock(start + task.duration) + (task.done ? " · Done" : ""),
    );
    const time = document.createElement("input");
    time.type = "time";
    time.value = clock(start);
    time.setAttribute("aria-label", "Reschedule " + task.action);
    time.onchange = () =>
      commit(() => move(state, task.id, minutes(time.value)), null, $("calendar-message"));
    box.prepend(time);
  }
  if (!$("calendar").children.length)
    $("calendar").textContent = "No blocks scheduled.";
}

function actionTime(block) {
  return (block.today ? "" : block.date + " · ") + clock(block.start);
}

function renderHub(now) {
  const today = day(now);
  const blocks = schedule(state, today);
  const remaining = state.tasks.filter((task) => !task.done).length;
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

$("hub-calendar").onclick = () => selectDate(day());
let quickCapture = false;
$("quick-capture").onclick = () => {
  quickCapture = true;
  location.hash = "#/tasks";
};

function renderSnapshot() {
  const now = new Date();
  renderHub(now);
  const { next } = snapshot(state, now);
  const first = state.onboarding === "confirmed" &&
    state.tasks.find((t) => t.id === state.goal.firstTaskId && !t.done);
  const combined = first && next && first.id === next.taskId;
  const status = next?.ongoing ? "In progress" : "Next action";
  // Show a goal action once, before any following block.
  const destination = $(combined ? "goal-next" : "goal-summary");
  if ($("first-step").parentElement !== destination)
    destination.append($("first-step"), $("first-focus"));
  $("first-step").hidden = !first;
  $("first-step").textContent = first ? "First action · " +
    (combined ? status + " · " : "") + nameForTask(first) +
    (combined ? " · " + actionTime(next) : "") : "";

  $("first-focus").replaceChildren();
  $("next-focus").replaceChildren();
  if (next) startButton($(combined ? "first-focus" : "next-focus"), next.task);

  const following = combined ? snapshot({
    ...state, blocks: state.blocks.filter((b) => b.taskId !== first.id),
  }, now).next : next;
  $("next").replaceChildren();
  $("next").hidden = Boolean(combined && !following);
  if (following) {
    row("next", (combined ? "Then" : status) + " · " + nameForTask(following.task),
      actionTime(following));
  } else if (!combined) {
    $("next").textContent = "No upcoming action";
  }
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
  if (commit(() => setArchived(state, element.id, archived), null, feedback)) {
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

function linkedWork(element, tasks, expanded) {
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
    title.textContent = nameForTask(task);
    const block = state.blocks.find((b) => b.taskId === task.id);
    const context = document.createElement(block ? "a" : "span");
    const status = task.done ? "Done" : "Open";
    if (block) {
      context.href = "#/calendar";
      context.textContent = status + " · " + block.date + " · " + clock(block.start);
      context.setAttribute("aria-label", context.textContent + " · View " + task.action + " in Calendar");
      context.onclick = () => selectDate(block.date);
    } else {
      context.textContent = status + " · Unscheduled";
    }
    item.append(title, context);
    list.append(item);
  }
  details.append(summary, list);
  return details;
}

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
  const links = new Map();
  for (const task of state.tasks) {
    if (!links.has(task.elementId)) links.set(task.elementId, []);
    links.get(task.elementId).push(task);
  }
  const query = search.value.trim().toLowerCase();
  const filtered = query || linkedOnly.checked;
  let matches = 0;
  $("para").replaceChildren();
  const active = captureElements(state).length;
  $("catalog-total").textContent = active + " active · " + zoneElements(state, "Archives").length + " archived";
  for (const group of [...activeGroups, "Archives"]) {
    const archived = group === "Archives";
    const items = zoneElements(state, group).filter((e) =>
      (!query || String(e.name).toLowerCase().includes(query)) &&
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
      const tasks = links.get(element.id) ?? [];
      const legacy = !activeGroups.includes(element.group);
      row.append(name);
      if (archived || !tasks.length) {
        const meta = document.createElement("span");
        const origin = legacy ? "Legacy · No original group" : element.group;
        meta.textContent = archived ? origin : "No tasks";
        row.append(meta);
      }
      if (tasks.length) row.append(linkedWork(element, tasks, expanded));
      if (!legacy) {
        const button = document.createElement("button");
        button.value = element.id;
        button.textContent = archived ? "Restore" : "Manage";
        button.setAttribute("aria-label", button.textContent + " " + element.name);
        button.onclick = () => archived ? archive(element, false) : openEditor(element);
        row.append(button);
      }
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
  if (event.key !== "sophia.v1") return;
  try {
    state = load(localStorage, false);
    render();
  } catch {
    $("catalog-status").textContent = "Cannot refresh planner. Check browser storage.";
  }
});

const sections = new Map([
  ["#/home", $("home")],
  ["#/tasks", $("tasks")],
  ["#/calendar", $("day")],
  ["#/para", $("catalog")],
]);

function navigate(focus) {
  const route = sections.has(location.hash) ? location.hash : "#/home";
  for (const [hash, section] of sections) section.hidden = hash !== route;
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === route) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const heading = sections.get(route).querySelector("h1");
  document.title = heading.textContent + " · Sophia";
  updateTimer();
  if (quickCapture && route === "#/tasks") {
    quickCapture = false;
    $("raw").focus();
  } else if (focus && route === "#/home" && state.focus.active) $("focus-title").focus();
  else if (focus) heading.focus({ preventScroll: true });
  if (focus) window.scrollTo(0, 0);
}
navigate(false);
window.addEventListener("hashchange", () => navigate(true));

// Refresh only the read-only sections when a scheduled start passes.
function refreshAtMinute() {
  setTimeout(() => {
    renderSnapshot();
    renderFocusReview();
    refreshAtMinute();
  }, 60000 - Date.now() % 60000);
}
refreshAtMinute();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    updateTimer();
    renderSnapshot();
    renderFocusReview();
  }
});

const explanations = {
  "ai-unconfigured": "AI is not configured.",
  "provider-failed": "Could not get a usable proposal.",
  "no-slot": "No free slot was found today or tomorrow.",
};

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
  const snapshot = state;
  $("review").hidden = true;
  message.textContent = "";
  if (mode !== "manual") message.textContent = "Preparing proposal…";
  let { draft, reasons } = await prepareReview(mode, {
    raw, state, now: new Date().toISOString(),
  });
  if (current !== revision) return;
  if (draft && (snapshot !== state ||
      !captureElements(state).some((e) => e.id === draft.elementId))) {
    draft = null;
    reasons = ["provider-failed"];
  }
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
    duration: Number($("duration").value),
    slot,
  };
  if (commit(() => {
    return validate(state, proposal, crypto.randomUUID());
  }, slot.date)) {
    $("review").hidden = true;
    $("raw").value = "";
  }
};
