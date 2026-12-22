import {
  elements,
  day,
  clock,
  minutes,
  validate,
  schedule,
  move,
  toggle,
  snapshot,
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
  message.textContent = "Cannot open planner. Check browser storage.";
  throw Error(message.textContent);
}

const label = (e) => e.group + " · " + e.name;
for (const e of elements) $("element").add(new Option(label(e), e.id));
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

function commit(change, date) {
  try {
    state = save(change());
    if (date) $("view").value = date;
    message.textContent = "";
    render();
    return true;
  } catch (error) {
    message.textContent =
      error.name === "Error"
        ? error.message
        : "Cannot save. Check browser storage.";
    render();
    return false;
  }
}

function render() {
  for (const id of ["todo", "calendar"]) $(id).replaceChildren();
  const name = (t) => t.action + (t.example ? " · Example" : "");
  for (const t of [...state.tasks].reverse()) {
    const b = state.blocks.find((b) => b.taskId === t.id);
    const box = row(
      "todo",
      name(t),
      elements.find((e) => e.id === t.elementId).name +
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
      name(task),
      "Until " + clock(start + task.duration) + (task.done ? " · Done" : ""),
    );
    const time = document.createElement("input");
    time.type = "time";
    time.value = clock(start);
    time.setAttribute("aria-label", "Reschedule " + task.action);
    time.onchange = () =>
      commit(() => move(state, task.id, minutes(time.value)));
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
    row("next", "Next action · " + next.task.action + (next.task.example ? " · Example" : ""),
      next.date + " · " + clock(next.start));
  } else {
    $("next").textContent = "No upcoming action. Schedule your next action above.";
  }

  $("para").replaceChildren();
  for (const { group, members, completed, linked } of zones) {
    const card = document.createElement("article");
    const title = document.createElement("h3");
    title.textContent = group + " · " + members.length;
    const names = document.createElement("small");
    names.textContent = members.map((e) => e.name).join(", ") || "No items yet";
    card.append(title, names);
    if (linked) {
      const count = document.createElement("strong");
      count.textContent = completed + " / " + linked;
      const bar = document.createElement("progress");
      bar.max = linked;
      bar.value = completed;
      bar.setAttribute("aria-label", group + " tasks completed");
      card.append(count, " tasks done", bar);
    } else {
      card.append("No linked tasks");
    }
    $("para").append(card);
  }
}
render();

// Refresh only the read-only section when a scheduled start passes.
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
      if (snapshot !== state) draft = null;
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
