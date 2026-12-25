import { taskTree } from "./subtasks.js";
import { adjustments } from "./adjust.js";
import { badges } from "./tasks.js";
import { validDeadline, clock, day, fits, schedule, weekOf } from "./domain.js";

const noon = date => new Date(date + "T12:00");
const format = (date, options) => noon(date).toLocaleDateString("en", options);
const full = date => format(date, { dateStyle: "full" });

export function shift(date, mode, delta) {
  const d = noon(date);
  if (mode !== "month") return day(d, delta * (mode === "week" ? 7 : 1));
  const target = d.getDate();
  d.setMonth(d.getMonth() + delta + 1, 0);
  d.setDate(Math.min(target, d.getDate()));
  return day(d);
}

export function monthOf(state, date) {
  const first = noon(date);
  first.setDate(1);
  const offset = (first.getDay() + 6) % 7;
  const last = noon(date);
  last.setMonth(last.getMonth() + 1, 0);
  const length = Math.ceil((offset + last.getDate()) / 7) * 7;
  return Array.from({ length }, (_, i) => {
    const date = day(first, i - offset);
    return { date, blocks: schedule(state, date) };
  });
}

function node(tag, name, text = "") {
  const el = document.createElement(tag);
  el.className = name;
  el.textContent = text;
  return el;
}
function button(name, label, click) {
  const el = node("button", name);
  el.title = label;
  el.setAttribute("aria-label", label);
  el.onclick = click;
  return el;
}

export function calendarWorkspace(read, open, apply) {
  const $ = id => document.getElementById(id);
  const view = $("view"), filter = $("cal-filter"), grid = $("cal-grid"), strip = $("week");
  let mode = "week", today, selected, elements, tree;
  const adjust = adjustments(read, apply);

  function saved(id) {
    const task = read().tasks.find(t => t.id === id);
    if (filter.value && filter.value !== task.elementId) {
      filter.value = "";
      render();
    }
    const card = [...$("calendar").children].find(el => el.dataset.blockTask === id);
    card?.focus();
  }

  function add(date, start) {
    if (start === undefined) {
      const blocks = schedule(read(), date);
      const now = new Date();
      const from = date === day(now) ? now.getHours() * 60 + now.getMinutes() : 480;
      const slots = Array.from({ length: 24 }, (_, i) => 480 + i * 30).filter(t => fits(blocks, t, 30));
      start = slots.find(t => t >= from) ?? slots[0] ?? 480;
    }
    open(null, { date, start }, filter.value, saved);
  }

  function event(block, kind) {
    const { task, start, date } = block;
    const element = elements.get(task.elementId);
    const group = element?.archived ? "Archives" : element?.group;
    const name = element?.name ?? "Unknown element";
    const title = (task.done ? "✓ " : "") + tree.title(task) + (task.example ? " · Example" : "");
    const time = clock(start) + "–" + clock(start + task.duration);
    const meta = [group, name, task.done && "Done"].filter(Boolean).join(" · ");
    const flags = badges(task, date);
    const description = [title, full(date), time, meta, ...Array.from(flags.children, el => el.textContent)];
    const card = button("cal-event " + kind, description.join(", "),
      () => open(task, read().blocks.find(b => b.taskId === task.id), filter.value, saved));
    if (flags.childElementCount) card.title = description.join(", ");
    card.dataset.blockTask = task.id;
    card.dataset.start = start;
    card.dataset.group = group;
    card.append(node("span", "cal-time", kind === "chip" ? clock(start) : time),
      node("strong", "", title));
    if (kind !== "chip") card.append(node("span", "cal-meta", meta));
    if (kind === "agenda-event" && flags.childElementCount) card.append(flags);
    if (kind === "timed") {
      card.style.top = (start - 480) / 720 * 100 + "%";
      card.style.height = task.duration / 720 * 100 + "%";
      if (task.duration < 45) card.classList.add("short");
      if (!tree.locked(task)) adjust.attach(card, block);
    }
    return card;
  }

  function select(date, intoDay = false) {
    if (intoDay) mode = "day";
    view.value = date;
    render();
    const target = $("surface").querySelector('[aria-pressed="true"]') ?? $("period");
    target.focus({ preventScroll: true });
  }

  function dateButton({ date, blocks }, month) {
    const label = full(date) + (date === today ? " · Today" : "") +
      (blocks.length ? " · " + blocks.length + " scheduled" : " · No blocks");
    const el = button("cal-date", label, () => month && date === selected ? add(date) : select(date));
    el.setAttribute("aria-pressed", date === selected);
    if (date === today) el.setAttribute("aria-current", "date");
    if (!month) el.append(format(date, { weekday: "short" }));
    el.append(node("b", "", noon(date).getDate()));
    const dots = node("span", "dots");
    for (const b of blocks.slice(0, 3)) {
      const dot = node("i", "");
      dot.dataset.group = elements.get(b.task.elementId)?.group;
      dots.append(dot);
    }
    el.append(dots);
    return el;
  }

  function monthCell(entry) {
    const { date, blocks } = entry;
    const cell = node("div", "cal-cell");
    if (date.slice(0, 7) !== selected.slice(0, 7)) cell.classList.add("outside");
    const create = button("cell-add", "Add block on " + full(date), () => add(date));
    create.textContent = "+";
    cell.append(dateButton(entry, true), create);
    for (const b of blocks.slice(0, 2)) cell.append(event(b, "chip"));
    if (blocks.length > 2) {
      const more = button("more", "See all blocks on " + full(date), () => select(date, true));
      more.textContent = "+" + (blocks.length - 2) + " more";
      cell.append(more);
    }
    cell.onclick = e => { if (e.target === cell) add(date); };
    return cell;
  }

  function column({ date, blocks }) {
    const col = node("div", "cal-col");
    col.dataset.date = date;
    col.classList.toggle("chosen", date === selected);
    if (date === today) col.id = "current-column";
    for (let t = 480; t < 1200; t += 60) {
      const slot = button("slot", "Add block " + full(date) + " at " + clock(t), e => {
        const half = e.detail && e.clientY >= slot.getBoundingClientRect().top + slot.offsetHeight / 2;
        add(date, t + (half ? 30 : 0));
      });
      slot.tabIndex = date === selected && t === 480 ? 0 : -1;
      slot.onkeydown = e => {
        const arrows = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -12, ArrowRight: 12 };
        if (!Object.hasOwn(arrows, e.key)) return;
        e.preventDefault();
        const slots = [...grid.querySelectorAll(".slot")].filter(s => s.offsetWidth);
        slots[slots.indexOf(slot) + arrows[e.key]]?.focus();
      };
      col.append(slot);
    }
    for (const b of blocks) col.append(event(b, "timed"));
    return col;
  }

  function tick() {
    const now = new Date();
    if (day(now) !== today) return render();
    $("now-line")?.remove();
    const minutes = now.getHours() * 60 + now.getMinutes();
    if (!$("current-column") || minutes < 480 || minutes >= 1200) return;
    const line = node("div", "", clock(minutes));
    line.id = "now-line";
    line.style.top = (minutes - 480) / 720 * 100 + "%";
    $("current-column").append(line);
  }

  function render() {
    adjust.cancel();
    $("adjust-guide").hidden = mode === "month";
    const state = read();
    tree = taskTree(state);
    elements = new Map(state.elements.filter(Boolean).map(e => [e.id, e]));
    const choice = filter.value;
    filter.replaceChildren(...Array.from($("task-element").options, option => option.cloneNode(true)));
    filter.value = [...filter.options].some(o => o.value === choice) ? choice : "";
    today = day();
    selected = view.value || today;
    view.value = selected;
    $("day").dataset.mode = mode;
    for (const tab of $("modes").children) tab.setAttribute("aria-pressed", tab.value === mode);
    const month = mode === "month";
    const entries = month ? monthOf(state, selected) : mode === "week" ? weekOf(state, selected)
      : [{ date: selected, blocks: schedule(state, selected) }];
    for (const entry of entries) {
      if (filter.value) entry.blocks = entry.blocks.filter(b => b.task.elementId === filter.value);
    }
    const active = entries.find(e => e.date === selected);
    const blocks = entries.filter(e => !month || e.date.slice(0, 7) === selected.slice(0, 7)).flatMap(e => e.blocks);
    const total = blocks.reduce((sum, b) => sum + b.task.duration, 0);
    $("cal-summary").textContent = blocks.length ? blocks.length + (blocks.length === 1 ? " block" : " blocks") +
      " · " + (total >= 60 ? Math.floor(total / 60) + "h " : "") + (total % 60 ? total % 60 + "m " : "") +
      "scheduled · " + blocks.filter(b => b.task.done).length + " done" : "No blocks this " + mode;
    const late = blocks.filter(b => !b.task.done && validDeadline(b.task.deadline) && b.date > b.task.deadline);
    if (late.length) {
      const first = late[0];
      const jump = button("deadline-link", "Show first block scheduled after deadline", () => {
        select(first.date);
        const card = [...$("calendar").children].find(el => el.dataset.blockTask === first.task.id);
        card?.focus();
        card?.scrollIntoView({ block: "center" });
      });
      jump.textContent = late.length + " scheduled after deadline →";
      $("cal-summary").append(jump);
    }
    $("period").textContent = mode === "week"
      ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" })
        .formatRange(noon(entries[0].date), noon(entries[6].date))
      : format(selected, { month: "long", year: "numeric", day: month ? undefined : "numeric" });
    for (const [id, delta] of [["previous-week", -1], ["next-week", 1]]) {
      const next = shift(selected, mode, delta);
      $(id).disabled = !/^\d{4}-/.test(next) || next.startsWith("0000");
      $(id).setAttribute("aria-label", (delta < 0 ? "Previous " : "Next ") + mode);
      $(id).onclick = () => { view.value = next; render(); };
    }
    $("selected-day").textContent = (selected === today ? "Today · " : "") +
      format(selected, { weekday: "long", month: "short", day: "numeric" });
    $("calendar").replaceChildren(...active.blocks.map(b => event(b, "agenda-event")));
    if (!active.blocks.length) $("calendar").textContent = "No blocks scheduled.";
    strip.replaceChildren();
    grid.replaceChildren();
    if (month) {
      for (const e of entries.slice(0, 7)) strip.append(node("span", "", format(e.date, { weekday: "short" })));
      grid.append(...entries.map(monthCell));
    } else {
      if (mode === "week") strip.append(node("span", "local", "Local"), ...entries.map(e => dateButton(e, false)));
      const rail = node("div", "rail");
      for (let t = 480; t <= 1200; t += 60) rail.append(node("span", "", clock(t)));
      grid.append(rail, ...entries.map(column));
      const chosen = grid.querySelector(".chosen");
      if (chosen) $("surface").scrollLeft = chosen.offsetLeft - grid.offsetLeft - 62;
    }
    tick();
  }

  for (const tab of $("modes").children) tab.onclick = () => { mode = tab.value; render(); };
  $("period").tabIndex = -1;
  $("new-block").onclick = () => add(selected);
  $("today-btn").onclick = () => { view.value = day(); render(); };
  view.onchange = filter.onchange = render;
  function jump(date) {
    filter.value = "";
    view.value = date;
    render();
  }
  return {
    render, tick, jump,
    reveal(block) {
      jump(block.date);
      return [...$("calendar").children].find(card =>
        card.dataset.blockTask === block.taskId && Number(card.dataset.start) === block.start);
    },
  };
}
