import { readCurrent } from "./storage.js";
import { checkReminders, localInput, localTime, occurrence, remindersFor, respond, targets } from "./reminders.js";
import { reminderAlerts } from "./reminder-alerts.js";

function format(at) {
  return new Date(at).toLocaleString("en-GB", {
    dateStyle: "medium", timeStyle: "short",
  });
}

function describe(r) {
  if (r.mode === "fixed") return "Fixed time";
  const anchor = r.mode === "start" ? "Calendar start" : "09:00 on deadline day";
  return r.offset ? r.offset + " min before " + anchor : "At " + anchor;
}

function node(tag, text, style = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = style;
  return el;
}

export function reminderPanel($, apply) {
  const dialog = $("reminder-dialog"), list = $("reminder-list"), form = $("reminder-form");
  const open = $("reminder-open"), add = $("reminder-add"), rows = $("reminder-rows");
  const task = $("reminder-task"), mode = $("reminder-mode"), at = $("reminder-at");
  const offset = $("reminder-offset"), status = $("reminder-status"), preview = $("reminder-preview");
  const alerts = reminderAlerts($, refresh);
  let timer, draft, rendered;

  function showList(message = "") {
    draft = rendered = null;
    status.textContent = message;
    form.hidden = true;
    list.hidden = false;
    $("reminder-heading").textContent = "Reminders";
    refresh();
    dialog.scrollTop = 0;
  }

  function save(raw, change, message) {
    try {
      apply(state => {
        if (readCurrent() !== raw) throw Error("Planner changed. Review the latest reminders.");
        return change(state);
      });
      showList(message);
    } catch (error) {
      showList(error.name === "Error" ? error.message : "Cannot save. Check browser storage.");
    }
    (add.disabled ? $("reminder-close") : add).focus();
  }

  function value() {
    const target = draft.options.get(task.value);
    const rule = mode.value === "fixed" ? { at: localTime(at.value) } : { offset: offset.valueAsNumber };
    if (mode.value !== "fixed" && !offset.validity.valid) throw Error("Enter whole minutes from 0 to 10,080.");
    const r = { taskId: task.value, mode: mode.value, ...rule };
    const { due } = occurrence(r, target);
    if (!Number.isFinite(due)) throw Error("Choose an available schedule.");
    return { r, due };
  }

  function updatePreview() {
    const fixed = mode.value === "fixed";
    $("fixed-field").hidden = at.disabled = !fixed;
    $("offset-field").hidden = offset.disabled = fixed;
    try {
      const { due } = value();
      preview.textContent = format(due) + " · " + (due <= Date.now() ? "Already due. " : "") +
        (fixed ? "Keeps this instant if you travel." : "Follows the local schedule when it changes.");
      $("reminder-save").disabled = false;
    } catch (error) {
      preview.textContent = error.message;
      $("reminder-save").disabled = true;
    }
  }

  function setModes() {
    const target = draft.options.get(task.value);
    for (const option of mode.options)
      option.disabled = option.value !== "fixed" && !target[option.value];
    if (mode.selectedOptions[0]?.disabled) mode.value = "fixed";
    updatePreview();
  }

  function edit(raw, options, original) {
    if (!options.size) return;
    draft = { raw, options, original };
    task.replaceChildren(...Array.from(options, ([id, t]) => new Option(t.title, id)));
    task.disabled = !!original;
    if (original) task.value = original.taskId;
    mode.value = original?.mode ?? "fixed";
    at.value = localInput(new Date(original?.at ?? Date.now() + 3600000));
    offset.value = original?.offset ?? 15;
    $("reminder-heading").textContent = original ? "Edit reminder" : "Add reminder";
    status.textContent = original && ("acknowledgedAt" in original || "snoozedUntil" in original)
      ? "Saving resets the previous acknowledgement or snooze." : "";
    list.hidden = true;
    form.hidden = false;
    setModes();
    dialog.scrollTop = 0;
    (original ? mode : task).focus();
  }

  task.onchange = setModes;
  mode.onchange = at.oninput = offset.oninput = updatePreview;
  form.onsubmit = event => {
    event.preventDefault();
    if (!draft || !dialog.open) return;
    updatePreview();
    if ($("reminder-save").disabled) return;
    const { raw, original } = draft;
    const { r } = value();
    const unchanged = original && original.mode === r.mode && original.at === r.at && original.offset === r.offset &&
      !("acknowledgedAt" in original || "snoozedUntil" in original);
    save(raw, state => {
      if (unchanged) return state;
      const reminders = (state.reminders ?? []).filter(item => item.id !== original?.id);
      return { ...state, reminders: [...reminders, { id: crypto.randomUUID(), ...r }] };
    }, unchanged ? "Reminder unchanged." : "Reminder saved.");
  };

  function draw(raw, state, items) {
    const available = targets(state);
    const remaining = new Map(available);
    for (const { r } of items) remaining.delete(r.taskId);
    add.disabled = !remaining.size;
    add.onclick = () => edit(raw, remaining);
    $("reminder-summary").textContent = !available.size ? "Add an open task in Todo first." :
      !remaining.size ? "Every open task has a reminder." : "One reminder per task";
    const active = document.activeElement;
    const restore = rows.contains(active) && active.dataset.action;
    rows.replaceChildren();
    if (!items.length) rows.append(node("p", "No reminders yet. Choose an open task to get started."));
    for (const [heading, group] of [
      ["Due", items.filter(i => i.ready)],
      ["Upcoming", items.filter(i => !i.ready && i.status !== "Acknowledged")],
      ["Acknowledged", items.filter(i => i.status === "Acknowledged")],
    ]) {
      if (!group.length) continue;
      rows.append(node("h3", heading + " · " + group.length, heading === "Due" ? "due" : ""));
      for (const { r, target, status, due, ready } of group) {
        const card = node("article", "");
        const actions = node("div", "", "reminder-actions");
        const label = status + " · " + format(r.acknowledgedAt ?? due);
        card.append(node("strong", target.title), node("div", label, ready ? "due" : ""),
          node("small", describe(r)), actions);
        function button(text, name, action, style = "quiet") {
          const b = node("button", text, style);
          b.dataset.action = r.id + "." + name;
          b.setAttribute("aria-label", text + " · " + target.title);
          b.onclick = action;
          actions.append(b);
        }
        const act = (name, message) => () => save(raw, s => respond(s, r.id, name), message);
        if (ready) {
          button("Acknowledge", "ack", act("acknowledge", "Acknowledged. Task stays open."), "");
          button("Snooze 10 min", "snooze", act("snooze", "Snoozed for 10 minutes."));
        }
        button("Edit", "edit", () => edit(raw, available, r));
        button("Delete", "delete", act("delete", "Reminder deleted."), "quiet remove");
        rows.append(card);
      }
    }
    if (restore) (Array.from(rows.querySelectorAll("button")).find(b => b.dataset.action === restore)
      ?? $("reminder-close")).focus();
  }

  function refresh() {
    clearTimeout(timer);
    let delay = 60000;
    try {
      const raw = readCurrent(), state = JSON.parse(raw);
      checkReminders(state);
      const now = Date.now(), items = remindersFor(state, now);
      const ready = items.filter(item => item.ready);
      const count = $("reminder-count");
      count.hidden = !ready.length;
      count.textContent = ready.length > 99 ? "99+" : ready.length ? String(ready.length) : "";
      open.setAttribute("aria-label", ready.length ? "Reminders · " + ready.length + " due" : "Reminders");
      for (const item of items) {
        if (item.status === "Due now") delay = Math.min(delay, item.due + 60000 - now);
        if (item.due > now && item.status !== "Acknowledged") delay = Math.min(delay, item.due - now);
      }
      if (dialog.open) {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        $("reminder-workspace").textContent = $("workspace-name").textContent + " · " + zone;
        const signature = JSON.stringify([raw, zone, items.map(i => [i.status, i.due])]);
        if (!draft && signature !== rendered) {
          draw(raw, state, items);
          rendered = signature;
        }
      }
      alerts.check(ready, raw);
    } catch {
      alerts.disable();
      $("reminder-count").hidden = true;
      open.setAttribute("aria-label", "Reminders unavailable");
      rows.replaceChildren();
      rendered = null;
      add.disabled = true;
      status.textContent = "Cannot read reminders. Check storage and reload.";
    }
    timer = setTimeout(refresh, delay);
  }

  open.onclick = () => {
    dialog.showModal();
    showList();
  };
  $("reminder-close").onclick = () => dialog.close();
  $("reminder-cancel").onclick = () => {
    showList();
    (add.disabled ? $("reminder-close") : add).focus();
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    draft = rendered = null;
    rows.replaceChildren();
    task.replaceChildren();
  };
  window.addEventListener("hashchange", () => dialog.close());
  window.addEventListener("focus", refresh);
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
  return { refresh, disable: alerts.disable };
}
