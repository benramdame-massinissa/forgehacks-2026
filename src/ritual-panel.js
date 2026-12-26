import { clock, day, minutes, progress } from "./domain.js";
import { goalId } from "./goals.js";
import { key, readCurrent, replaceCurrent, VerificationError } from "./storage.js";
import { canArchive, periods, preview, sources, startDraft, timeChoices } from "./rituals.js";

const paths = {
  day: ["Plan the day", "Choose up to three tasks and find room for them.", "What matters today?", "Make space"],
  week: ["Weekly review", "Clear loose ends and decide what comes next.", "Clear your capture", "Look back",
    "Look ahead", "Sort loose notes", "Choose next week’s work"],
  month: ["Monthly light", "Revisit commitments and choose your direction.", "Take a wider look",
    "Close a finished project", "Someday / Maybe", "Choose your Home priority"],
};
const range = pair => pair.join(" – ");
const scope = (kind, dates) => ({ day: dates.today, week: range(dates.week), month: dates.month })[kind];
const draftKey = kind => key + ".review." + kind;
const find = (list, id) => list.find(item => item.id === id);
function select(list, id, fields) {
  const index = list.findIndex(item => item.id === id);
  if (index >= 0) list.splice(index, 1);
  if (fields) list.push({ id, ...fields });
}
function el(tag, text = "", style = "") {
  const node = document.createElement(tag);
  node.className = style;
  node.textContent = text;
  return node;
}
function group(...children) {
  const row = el("div", "", "ritual-actions");
  row.append(...children);
  return row;
}
function line(title, detail, ...buttons) {
  const box = el("div", "", "ritual-line");
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", title);
  const copy = el("div");
  copy.append(el("strong", title), el("small", detail));
  box.append(copy);
  if (buttons.length) box.append(group(...buttons));
  return box;
}
function label(name, input) {
  const box = el("label", name);
  box.append(input);
  return box;
}
function dropdown(entries, value, change) {
  const input = el("select");
  for (const [id, text] of entries) input.add(new Option(text, id));
  input.value = value;
  input.onchange = () => change(input.value);
  return input;
}
function blank(container, list, text) {
  if (!list.length) container.append(el("p", text, "ritual-empty"));
}
const booked = b => b ? b.date + " · " + clock(b.start) : "Unscheduled";

// A pause stores only selections and a fingerprint, never a second planner or raw capture.
async function fingerprint(raw) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(digest)).join(".");
}

export function ritualPanel($, reveal, capture, refresh) {
  const body = $("ritual-body"), alert = $("ritual-alert");
  let draft, before, state, src, undo, shownDate, generation = 0;

  function report(message) {
    alert.textContent = message;
    alert.focus();
  }
  function button(text, run, style = "secondary") {
    const b = el("button", text, style);
    b.type = "button";
    b.onclick = async () => {
      try { await run(); }
      catch (error) { report(error.message || "Cannot complete this step. Check storage and try again."); }
    };
    return b;
  }
  function current() {
    if (before !== readCurrent()) throw Error("Workspace changed. Start again to see the latest records.");
    if (draft && draft.date !== day()) throw Error("The day changed. Start again with today’s dates.");
  }
  function open(type, record, text) {
    return button(text, () => {
      current();
      reveal(type, record);
    }, "text-link");
  }
  function heading(box, text, focus) {
    const h = el("h2", text);
    h.tabIndex = -1;
    box.append(h);
    if (focus) {
      h.focus({ preventScroll: true });
      requestAnimationFrame(() => { if (h.isConnected && !$("rituals").hidden) body.scrollIntoView({ block: "start" }); });
    }
  }
  function showReceipt(box, record) {
    const dates = periods(new Date(record.date + "T12:00"));
    box.append(el("p", paths[record.kind][0] + " · " + scope(record.kind, dates), "ritual-date"));
    blank(box, record.items, "No changes selected. Your plans stay as they are.");
    for (const item of record.items) {
      const task = src.tree.tasks.get(item.taskId);
      const block = src.blocks.get(item.taskId);
      const links = [];
      if (task) links.push(open("tasks", task, "Todo"));
      if (block) links.push(open("calendar", block, "Calendar · " + booked(block)));
      box.append(line(item.text, "", ...links));
    }
  }
  function snapshot() {
    before = readCurrent();
    state = JSON.parse(before);
    src = sources(state, new Date());
    shownDate = src.dates.today;
  }
  function hub(focus = true) {
    generation++;
    draft = null;
    snapshot();
    alert.textContent = "";
    body.replaceChildren();
    $("focus-review").hidden = false;
    const shelf = el("div", "", "ritual-shelf");
    body.append(shelf);
    for (const [kind, [name, description]] of Object.entries(paths)) {
      const paused = sessionStorage.getItem(draftKey(kind));
      const tile = button("", () => begin(kind, paused), "ritual-tile " + kind);
      tile.dataset.ritual = kind;
      tile.append(el("span", kind === "week" ? "Next week · " + scope(kind, src.dates) : scope(kind, src.dates)),
        el("strong", name), el("span", description), el("b", paused ? "Resume →" : "Begin →"));
      shelf.append(tile);
    }
    const records = state.reviews ?? [];
    if (records.length) {
      const history = el("section", "", "ritual-history");
      history.append(el("h2", "Saved reviews"));
      for (const r of records.slice().reverse()) {
        const entry = el("details");
        entry.append(el("summary", r.date + " · " + paths[r.kind][0]));
        entry.ontoggle = () => {
          if (entry.open && entry.childElementCount === 1) showReceipt(entry, r);
        };
        history.append(entry);
      }
      body.append(history);
    }
    if (focus) $("rituals").querySelector("h1").focus();
  }
  async function begin(kind, saved) {
    snapshot();
    const token = ++generation;
    if (saved) {
      let paused;
      try { paused = JSON.parse(saved); } catch { /* offer restart */ }
      const signature = await fingerprint(before);
      if (token !== generation || $("rituals").hidden) return;
      if (paused?.signature !== signature || paused?.draft?.date !== day() || paused.draft.kind !== kind) {
        if (!confirm("The date or workspace changed. Discard these paused choices and start again?")) return;
        sessionStorage.removeItem(draftKey(kind));
      } else draft = paused.draft;
    }
    draft ??= startDraft(kind, new Date());
    draw();
  }
  async function pause() {
    const token = generation, data = JSON.stringify(draft);
    current();
    const signature = await fingerprint(before);
    if (token !== generation || $("rituals").hidden || data !== JSON.stringify(draft)) return;
    current();
    const saved = JSON.stringify({ draft, signature });
    const name = draftKey(draft.kind);
    sessionStorage.setItem(name, saved);
    if (sessionStorage.getItem(name) !== saved) throw Error("Could not verify the pause. Stay on this page.");
    hub();
    body.prepend(el("p", "Paused in this tab. Resume today before editing the workspace.", "ritual-empty"));
  }

  function agenda(box, key) {
    const list = src[key];
    const title = key === "past" ? "Follow up" : "Prepare";
    if (key === "past") box.append(el("h3", "Past 14 days"));
    if (key === "ahead") box.append(el("h3", "Today and the next 13 days"));
    if (key !== "today") box.append(el("p", range(src.dates[key]) +
      " · Mark a block to include it in your review. No tasks will be created."));
    else box.append(el("h3", "Today’s calendar · " + src.dates.today));
    blank(box, list, "No bookings in this window.");
    for (const b of list) {
      const t = src.tree.tasks.get(b.taskId);
      const archived = src.active.has(t.elementId) ? "" : " · Archived notebook";
      const actions = [open("calendar", b, "Calendar")];
      if (key !== "today") {
        const mark = button(title, () => {
          select(draft[key], t.id, find(draft[key], t.id) ? null : {});
          mark.setAttribute("aria-pressed", !!find(draft[key], t.id));
        });
        mark.setAttribute("aria-pressed", !!find(draft[key], t.id));
        actions.push(mark);
      }
      box.append(line(src.tree.title(t), booked(b) + "–" + clock(b.start + t.duration) +
        (t.done ? " · Done" : "") + archived, ...actions));
    }
  }
  function chooseDay(box) {
    agenda(box, "today");
    const count = el("h3");
    count.setAttribute("aria-live", "polite");
    const update = () => count.textContent = "Open tasks · " + draft.picks.length + " of 3 chosen";
    update();
    box.append(count, el("small", "All open work in active PARA elements. Choose a task to preview a time."));
    blank(box, src.open, "No open tasks. You can leave the day clear.");
    const ordered = src.open.slice().sort((a, b) => Number(src.blocks.has(a.id)) - Number(src.blocks.has(b.id)));
    for (const t of ordered) {
      const pick = button("Choose", () => {
        if (!find(draft.picks, t.id) && draft.picks.length === 3)
          return report("Choose up to three. Release one first.");
        alert.textContent = "";
        select(draft.picks, t.id, find(draft.picks, t.id) ? null : {});
        pick.setAttribute("aria-pressed", !!find(draft.picks, t.id));
        update();
      });
      pick.setAttribute("aria-pressed", !!find(draft.picks, t.id));
      box.append(line(src.tree.title(t), booked(src.blocks.get(t.id)) + " · " + t.duration +
        " min" + (t.deadline ? " · Due " + t.deadline : ""), open("tasks", t, "Todo"), pick));
    }
  }
  function placeDay(box) {
    box.append(el("p", "Check the proposed starts for " + draft.date + ". Keep a task without changing its time if you prefer."));
    blank(box, draft.picks, "Nothing chosen yet. Go back to select a task or leave the day clear.");
    for (const row of timeChoices(state, draft.picks, new Date())) {
      const { task, block, reason } = row;
      const choice = find(draft.picks, task.id);
      if (!("start" in choice)) choice.start = row.start;
      const card = line(src.tree.title(task), booked(block) + " · " + task.duration + " min");
      box.append(card);
      if (reason) { card.append(el("small", reason)); continue; }
      const time = el("input");
      time.type = "time";
      if (choice.start !== null) time.value = clock(choice.start);
      time.oninput = () => choice.start = time.value ? minutes(time.value) : null;
      const keep = button(block ? "Keep current block" : "Leave unscheduled", () => {
        choice.start = null;
        time.value = "";
      });
      card.append(group(label(block ? "Move to today" : "Start today", time), keep));
      if (!block && row.start === null) card.append(el("small", "No time proposed. Leave blank to keep this priority unscheduled."));
    }
    agenda(box, "today");
  }
  function rawCapture(box) {
    const text = $("raw").value;
    box.append(el("p", "Todo · The current unsaved Capture in this tab. Reloading closes unvalidated text."));
    if (!text.trim()) return box.append(el("p", "No capture waiting. Continue to your calendar.", "ritual-empty"));
    box.append(el("blockquote", text), group(button("Open in Todo", capture), button("Discard capture", () => {
      if ($("raw").value !== text) return draw();
      if (!confirm("Discard this unsaved capture and any edited proposal? This cannot be undone.")) return;
      $("cancel").click();
      $("raw").value = "";
      draw();
    })));
  }
  function notes(box, monthly) {
    const list = monthly ? src.maybe : src.inbox;
    const cursor = monthly ? "idea" : "card";
    const choices = monthly ? draft.promotions : draft.notes;
    const index = draft[cursor];
    const note = list[index];
    box.append(el("p", monthly ?
      "Notes in a Resource named Someday / Maybe. Move an idea to an active Project or leave it here." :
      "Active notebook notes without linked tasks or prior filing, newest first. Choose a home or leave the card for later."));
    if (!list.length) return box.append(el("p", monthly ? "No ideas staged." : "No loose notes to sort.", "ritual-empty"));
    if (note) {
      const owner = src.active.get(note.elementId);
      const destinations = monthly ? src.projects.filter(e => e.id !== draft.archive) : [...src.active.values()];
      box.append(el("small", "Card " + (index + 1) + " of " + list.length + " · " + owner.group + " / " + owner.name),
        el("h3", note.title), el("blockquote", note.body));
      const input = dropdown([["", monthly ? "Leave in Someday / Maybe" : "Leave for later"],
        ...destinations.map(e => [e.id, (e.id === note.elementId ? "Keep here · " : "") + e.group + " / " + e.name])],
        find(choices, note.id)?.target ?? "", target => select(choices, note.id, target ? { target } : null));
      box.append(label(monthly ? "Project" : "PARA destination", input));
    }
    const actions = group();
    if (index) actions.append(button("Previous card", () => { draft[cursor]--; draw(); }));
    if (note && index + 1 < list.length)
      actions.append(button("Next card", () => { draft[cursor]++; draw(); }));
    box.append(actions);
  }
  function weekTasks(box) {
    const { week, later } = src.dates;
    box.append(el("p", range(week) + " · Open tasks due or booked next week, plus all unscheduled work in active notebooks. Deadlines don’t move blocks. Linked deadline reminders follow the new date."));
    blank(box, src.upcoming, "Nothing waiting for next week.");
    for (const t of src.upcoming) {
      const block = src.blocks.get(t.id);
      const card = line(src.tree.title(t), booked(block) + (t.deadline ? " · Due " + t.deadline : " · No deadline"),
        open("tasks", t, "Todo"));
      const options = [["", "Leave out"], ["keep", block ? "Keep as planned" : "Keep unscheduled"]];
      if (!t.repeat && state.focus?.active?.taskId !== t.id) options.push(["date", "Set deadline next week"], ["defer", "Defer deadline"]);
      const extra = el("div");
      function showDate() {
        extra.replaceChildren();
        const choice = find(draft.tasks, t.id);
        if (!choice || choice.action === "keep") return;
        const input = el("input");
        input.type = "date";
        if (choice.action === "date") [input.min, input.max] = week;
        else input.min = t.deadline >= later ? day(new Date(t.deadline + "T12:00"), 1) : later;
        input.value = choice.date ??= input.min;
        input.oninput = () => choice.date = input.value;
        extra.append(label("New deadline", input));
      }
      const menu = dropdown(options, find(draft.tasks, t.id)?.action ?? "", action => {
        select(draft.tasks, t.id, action ? { action } : null);
        showDate();
      });
      menu.setAttribute("aria-label", "Decision for " + src.tree.title(t));
      card.append(group(menu, extra));
      showDate();
      box.append(card);
    }
  }
  function overview(box) {
    if (state.cycle?.vision) box.append(el("blockquote", state.cycle.vision));
    box.append(el("h3", "Active goals"));
    blank(box, src.goals, "No active goals yet.");
    for (const g of src.goals) box.append(line(g.objective, [g === state.goal && "Home priority", g.area, g.endDate].filter(Boolean).join(" · ")));
    for (const [title, list] of [["Projects", src.projects], ["Areas", src.areas]]) {
      box.append(el("h3", title));
      blank(box, list, "No active " + title.toLowerCase() + ".");
      for (const e of list) {
        const [done, total] = progress(state, e.id);
        box.append(line(e.name, total ? done + " of " + total + " tasks done" : "No tasks", open("para", e, "P.A.R.A")));
      }
    }
  }
  function chooseOne(box, field, id, title, caption, action) {
    const pick = button(action, () => {
      draft[field] = draft[field] === id ? "" : id;
      for (const b of box.querySelectorAll("[aria-pressed]"))
        b.setAttribute("aria-pressed", b === pick && draft[field] === id);
    });
    pick.setAttribute("aria-pressed", draft[field] === id);
    box.append(line(title, caption, pick));
  }
  function archive(box) {
    box.append(el("p", "Choose one finished project. Only projects without open tasks are shown. Notes and history stay in Archives."));
    const available = src.projects.filter(e => canArchive(state, e.id));
    blank(box, available, "No projects ready to close.");
    for (const e of available) {
      if (draft.promotions.some(p => p.target === e.id))
        box.append(line(e.name, "Chosen for a Someday / Maybe idea. Change that choice first."));
      else chooseOne(box, "archive", e.id, e.name, progress(state, e.id)[1] + " tasks · " +
        (state.notes ?? []).filter(n => n.elementId === e.id).length + " notes", "Archive");
    }
  }
  function primary(box) {
    blank(box, src.goals, "No active goals. You can set a primary goal on Home.");
    for (const g of src.goals) {
      if (!goalId(g)) box.append(line(g.objective, "Legacy goal · Current Home priority"));
      else chooseOne(box, "primary", goalId(g), g.objective, g.area || "Active goal", g === state.goal ? "Keep primary" : "Make primary");
    }
  }
  const steps = {
    day: [chooseDay, placeDay],
    week: [rawCapture, box => agenda(box, "past"), box => agenda(box, "ahead"), box => notes(box, false), weekTasks],
    month: [overview, archive, box => notes(box, true), primary],
  };
  function skip() {
    const fields = { day: ["picks", "times"], week: ["", "past", "ahead", "notes", "tasks"],
      month: ["", "archive", "promotions", "primary"] };
    const field = fields[draft.kind][draft.step];
    if (field === "times") draft.picks.forEach(p => p.start = null);
    else if (field) draft[field] = Array.isArray(draft[field]) ? [] : "";
    advance();
  }
  function advance() {
    current();
    if (draft.step + 1 === steps[draft.kind].length) preview(state, draft, new Date());
    draft.step++;
    draw();
  }
  function restart() {
    if (!confirm("Discard these review choices and return to Review?")) return;
    sessionStorage.removeItem(draftKey(draft.kind));
    hub();
  }
  function draw(focus = true) {
    generation++;
    const { kind, step } = draft;
    const length = steps[kind].length, last = step === length;
    alert.textContent = "";
    $("focus-review").hidden = true;
    const box = el("section", "", "ritual-step " + kind);
    body.replaceChildren(box);
    const top = group(el("span", paths[kind][0] + " · " + (step + 1) + " / " + (length + 1), "eyebrow"),
      button("Pause & save draft", pause), button("Discard", restart, "text-link"));
    const meter = el("progress");
    meter.setAttribute("aria-label", "Current step");
    meter.max = length + 1;
    meter.value = step + 1;
    box.append(top, meter);
    heading(box, last ? "Check your choices" : paths[kind][step + 2], focus);
    const controls = group();
    controls.classList.add("ritual-controls");
    if (step) controls.append(button("Back", () => { draft.step--; draw(); }));
    const content = el("div");
    box.append(content);
    try {
      current();
      if (last) {
        const next = preview(state, draft, new Date());
        showReceipt(content, next.reviews.at(-1));
        content.append(el("p", "Confirm to save these choices together with one dated review. Everything else stays in place."));
        controls.append(button("Confirm & save", () => finish(next), "primary"));
      } else {
        steps[kind][step](content);
        controls.append(button("Skip step", skip), button(step + 1 === length ? "Preview" : "Continue", advance, "primary"));
      }
    } catch (error) {
      content.append(el("p", error.message, "ritual-empty"));
    }
    box.append(controls);
  }
  function replace(expected, replacement) {
    try { replaceCurrent(expected, replacement); }
    catch (error) {
      if (error instanceof VerificationError) {
        refresh();
        throw Error("Could not verify the write. Reload and check your review history before retrying.");
      }
      throw error;
    }
    refresh();
  }
  function finish(proposed) {
    current();
    const after = JSON.stringify(preview(state, draft, new Date()));
    if (after !== JSON.stringify(proposed)) throw Error("Choices changed. Preview them again.");
    replace(before, after);
    undo = { before, after };
    const kind = draft.kind;
    draft = null;
    snapshot();
    sessionStorage.removeItem(draftKey(kind));
    const box = el("section", "", "ritual-step " + kind);
    body.replaceChildren(box);
    box.append(el("span", "Saved · " + shownDate, "eyebrow"));
    heading(box, { day: "Your day is set", week: "That’s a wrap for the week", month: "Ready for the month ahead" }[kind], true);
    showReceipt(box, state.reviews.at(-1));
    box.append(group(button("Done", () => hub(), "primary"), button("Undo review", () => {
      replace(undo.after, undo.before);
      undo = null;
      hub();
      body.prepend(el("p", "Review undone. Previous workspace restored.", "ritual-empty"));
    })));
  }

  return {
    enter() {
      try { draft ? draw(false) : hub(false); } catch (error) { report(error.message); }
    },
    tick() {
      if (!$("rituals").hidden && shownDate !== day()) this.enter();
    },
    reset() {
      draft = undo = null;
      generation++;
      for (const kind of Object.keys(paths)) sessionStorage.removeItem(draftKey(kind));
      if (!$("rituals").hidden) hub(false);
    },
  };
}
