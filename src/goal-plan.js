import { clock, day, validDeadline, weekOf } from "./domain.js";
import { goalId, linkedTasks } from "./goals.js";
import { archivedElement } from "./milestones.js";
import { load, readCurrent } from "./storage.js";
import { taskTree } from "./subtasks.js";

// A date outside this week is still a reservation. Only a task with no
// Calendar block anywhere belongs to the unscheduled list.
export function goalWeek(state, date) {
  const { goal } = state;
  if (!goal) return null;
  const tree = taskTree(state);
  const tasks = linkedTasks(goal).map(id => tree.tasks.get(id)).filter(Boolean);
  const ids = new Set(tasks.map(t => t.id));
  const blocks = state.blocks.filter(b => ids.has(b.taskId));
  const booked = new Set(blocks.map(b => b.taskId));
  const linked = new Set(goal.elementIds);
  return {
    days: weekOf({ tasks, blocks }, date),
    dates: [...new Set(blocks.map(b => b.date))].sort(),
    unscheduled: tasks.filter(t => !booked.has(t.id)),
    elements: state.elements.filter(e => linked.has(e.id)),
    title: tree.title,
  };
}

const noon = date => new Date(date + "T12:00");
const range = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

export function goalPlanPanel($, read, reveal, reload) {
  const dialog = $("goal-plan"), jump = $("plan-jump"), notice = $("plan-notice");
  let selected, rendered, today;

  function unavailable() {
    dialog.close();
    $("plan-error").textContent = "Cannot open the plan. Check your workspace and reload.";
  }

  // A different tab can save before its storage event arrives. Never follow
  // a stale link into a replaced workspace, even if an ID was reused.
  function current(opening = false) {
    try {
      readCurrent();
      if (JSON.stringify(load(localStorage, false)) === JSON.stringify(read())) return true;
      reload();
      return opening && read().goal && !$("plan-error").textContent;
    } catch {
      unavailable();
    }
    return false;
  }

  function link(type, row, name, detail, date) {
    const button = node("button", "");
    if (detail) button.append(node("span", detail));
    button.append(node("strong", name));
    const destination = { calendar: "Calendar", tasks: "Todo", para: "P.A.R.A" }[type];
    button.setAttribute("aria-label", [date, detail, name, "Open in " + destination].filter(Boolean).join(" · "));
    button.onclick = () => {
      if (!current()) return;
      dialog.close();
      try { reveal(type, row); }
      catch { unavailable(); }
    };
    return button;
  }

  function draw(opening = false) {
    const state = read(), { goal } = state;
    if (!goal) {
      dialog.close();
      $("choose-outcome").focus();
      return;
    }
    rendered = state;
    today = day();
    const plan = goalWeek(state, selected ?? today);
    // Open on real work even when the nearest booking is weeks away.
    if (opening && plan.dates.length && !plan.days.some(d => d.blocks.length)) {
      selected = plan.dates.find(date => date >= today) ?? plan.dates.at(-1);
      return draw();
    }
    const { days, dates, unscheduled, elements, title } = plan;
    const taskName = t => (t.done ? "Done · " : "") + title(t) + (t.example ? " · Example" : "");
    $("plan-objective").textContent = goal.objective;
    $("plan-range").textContent = range.formatRange(noon(days[0].date), noon(days[6].date));
    for (const [id, delta] of [["plan-prev", -7], ["plan-next", 7]]) {
      const target = day(noon(selected ?? today), delta);
      $(id).disabled = !validDeadline(target);
      $(id).onclick = () => showWeek(target);
    }
    $("plan-jump-label").hidden = !dates.length;
    jump.replaceChildren(new Option("Choose a date", ""),
      ...dates.map(date => new Option(range.format(noon(date)), date)));
    const booked = days.some(d => d.blocks.length);
    $("plan-empty").textContent = booked ? "" : dates.length ? "No linked sessions this week. Choose a scheduled day to jump to its week."
      : unscheduled.length ? "No sessions scheduled. Open an unscheduled task in Todo to plan it."
      : "No tasks linked yet. Edit goal links to choose tasks from Todo.";
    $("plan-days").replaceChildren(...(booked ? days : []).map(({ date, blocks }) => {
      const line = node("div", ""), label = node("time", "");
      label.dateTime = date;
      if (date === today) label.setAttribute("aria-current", "date");
      label.append(node("b", date === today ? "Today" : noon(date).toLocaleDateString("en", { weekday: "short" })),
        short.format(noon(date)));
      const entries = node("div", blocks.length ? "" : "No sessions");
      for (const block of blocks) {
        const { task, start } = block;
        entries.append(link("calendar", block, taskName(task), clock(start) + "–" + clock(start + task.duration), range.format(noon(date))));
      }
      line.append(label, entries);
      return line;
    }));
    $("plan-unscheduled").replaceChildren(...unscheduled.map(t =>
      link("tasks", t, taskName(t), t.deadline ? "Due " + range.format(noon(t.deadline)) : "")));
    if (!unscheduled.length) $("plan-unscheduled").textContent = "No unscheduled tasks";
    $("plan-elements").replaceChildren(...elements.map(e =>
      link("para", e, e.name, archivedElement(e) ? "Archived" : e.group)));
    if (!elements.length) $("plan-elements").textContent = "No elements linked";
  }

  function showWeek(date) {
    if (!current()) return;
    selected = date;
    notice.textContent = "";
    draw();
  }

  $("see-plan").onclick = () => {
    $("plan-error").textContent = "";
    if (!current(true)) return;
    selected = null;
    notice.textContent = "";
    draw(true);
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  $("plan-today").onclick = () => showWeek(null);
  jump.onchange = () => {
    const date = jump.value;
    if (!date) return;
    showWeek(date);
    $("plan-days").querySelector('time[datetime="' + date + '"] + div button')?.focus();
  };
  $("plan-edit").onclick = () => {
    if (!current()) return;
    dialog.close();
    $("edit-goal").click();
    $("goal-work").open = true;
    $("goal-search").focus();
  };
  $("plan-close").onclick = () => dialog.close();
  window.addEventListener("hashchange", () => dialog.close());

  function refresh(now) {
    if (!dialog.open || (read() === rendered && day(now) === today)) return;
    const switched = !read().goal || goalId(read().goal) !== goalId(rendered.goal);
    if (read() !== rendered) {
      if (switched) selected = null;
      notice.textContent = "Workspace changed. Showing the latest plan.";
    }
    draw(switched);
    if (dialog.open && !dialog.contains(document.activeElement)) $("plan-close").focus();
  }
  return { refresh, unavailable };
}
