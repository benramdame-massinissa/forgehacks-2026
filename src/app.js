import {
  elements,
  day,
  clock,
  minutes,
  validate,
  schedule,
  move,
  toggle,
  progress,
} from "./domain.js";
import { propose, firstSlot } from "./proposal.js";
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
  for (const id of ["todo", "calendar", "para"]) $(id).replaceChildren();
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
  for (const e of elements) {
    const [done, total] = progress(state, e.id);
    const box = row("para", e.name, e.group);
    const count = document.createElement("strong");
    count.textContent = done + " / " + total;
    box.append(count);
  }
}
render();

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
$("cancel").onclick = $("raw").oninput = () => {
  $("review").hidden = true;
  message.textContent = "";
};
$("capture").onsubmit = async (event) => {
  event.preventDefault();
  message.textContent = "";
  try {
    const p = await propose({
      raw: $("raw").value,
      state,
      now: new Date().toISOString(),
    });
    $("action").value = p.action;
    $("element").value = p.elementId;
    $("duration").value = p.duration;
    suggest(p.slot);
    $("review").hidden = false;
  } catch (error) {
    message.textContent = error.message;
  }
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
  if (commit(() => validate(state, proposal, crypto.randomUUID()), slot.date)) {
    $("review").hidden = true;
    $("raw").value = "";
  }
};
