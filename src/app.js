import {
  captureElements,
  day,
  clock,
  minutes,
  validate,
  schedule,
  move,
  toggle,
  snapshot,
  zoneElements,
} from "./domain.js";
import { propose } from "./server-proposal.js";
import { propose as offline, firstSlot } from "./proposal.js";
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
for (const e of captureElements(state)) $("element").add(new Option(label(e), e.id));
$("view").value = day();
$("view").onchange = render;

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

function render() {
  for (const id of ["todo", "calendar"]) $(id).replaceChildren();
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
  }
  for (const { task, start } of schedule(state, $("view").value)) {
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
  renderSnapshot();
}

function renderSnapshot() {
  const { zones, next } = snapshot(state);
  $("next").replaceChildren();
  if (next) {
    const status = next.ongoing ? "In progress" : "Next action";
    const when = (next.today ? "" : next.date + " · ") + clock(next.start);
    row("next", status + " · " + nameForTask(next.task), when);
  } else {
    $("next").textContent = "No upcoming action";
  }

  $("para").replaceChildren();
  for (const { group, count } of zones) {
    const card = document.createElement("article");
    const title = document.createElement("h3");
    title.textContent = group + " · " + count;
    card.append(title);
    for (const element of zoneElements(state, group)) {
      const name = document.createElement("div");
      name.textContent = element.name;
      card.append(name);
    }
    if (!count) {
      const empty = document.createElement("small");
      empty.textContent = "No items yet";
      card.append(empty);
    }
    $("para").append(card);
  }
}
render();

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
  if (focus) heading.focus({ preventScroll: true });
}
navigate(false);
window.addEventListener("hashchange", () => navigate(true));

// Refresh only the read-only sections when a scheduled start passes.
function refreshAtMinute() {
  setTimeout(() => {
    renderSnapshot();
    refreshAtMinute();
  }, 60000 - Date.now() % 60000);
}
refreshAtMinute();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) renderSnapshot();
});

function suggest(slot) {
  $("date").value = slot?.date ?? "";
  $("start").value = slot ? clock(slot.start) : "";
  $("hint").textContent = !slot
    ? "No suggestion. Check duration or choose a free date and time."
    : (slot.date === day() ? "Today" : "Tomorrow") +
      " · First opening within 08:00–20:00.";
}
$("duration").oninput = () =>
  suggest(firstSlot(state, Number($("duration").value), new Date()));
for (const id of ["date", "start"])
  $(id).oninput = () => {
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
  let draft;
  if (mode !== "manual") {
    message.textContent = "Preparing proposal…";
    try {
      const provider = mode === "offline" ? offline : propose;
      draft = await provider({ raw, state, now: new Date().toISOString() });
      if (current !== revision) return;
      if (snapshot !== state || !captureElements(state).some((e) => e.id === draft?.elementId))
        draft = null;
    } catch {
      if (current !== revision) return;
    }
    message.textContent = draft ? "" :
      "No usable proposal or free slot. Complete the details manually.";
  }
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
    state = load();
    return validate(state, proposal, crypto.randomUUID());
  }, slot.date)) {
    $("review").hidden = true;
    $("raw").value = "";
  }
};
