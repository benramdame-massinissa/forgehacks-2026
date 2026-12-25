import { taskTree } from "./subtasks.js";
import { clock, day, minutes, validDeadline } from "./domain.js";
import { approveDay, dayProblem, planDay } from "./day-plan.js";
import { undoSlot } from "./replan.js";

export function dayPanel($, read, apply) {
  const panel = $("day-plan"), date = $("daily-date"), list = $("daily-rows");
  const status = $("daily-status"), excluded = $("daily-excluded");
  const skipped = new Set(), edits = new Map();
  const report = message => {
    status.textContent = message;
    status.focus();
  };

  function receipt(row, applied) {
    const line = document.createElement("div");
    const undo = document.createElement("button");
    undo.textContent = "Undo";
    undo.setAttribute("aria-label", "Undo scheduling " + row.task.action);
    line.append(row.task.action + " · " + applied.date + " at " + clock(applied.start) + " ", undo);
    const history = $("daily-history");
    const previous = history.querySelector("button");
    if (previous) previous.disabled = true;
    if (row.issue === "After deadline") line.append(" Undo restores the original late block.");
    history.prepend(line);
    undo.onclick = () => {
      if (history.firstElementChild !== line) return;
      try {
        apply(state => undoSlot(state, { ...row, applied, restoreOriginal: true }));
        line.remove();
        if (previous) previous.disabled = false;
        refresh("Original schedule restored.");
      } catch (error) {
        report("Cannot undo. " + error.message);
      }
    };
  }

  function refresh(message = "") {
    list.replaceChildren();
    excluded.hidden = true;
    $("daily-count").textContent = "";
    const now = new Date();
    date.min = day(now);
    if (!validDeadline(date.value) || date.value < date.min) return report("Choose today or a later date.");
    let snapshot;
    try { snapshot = read(); }
    catch { return report("Cannot read planner. Check browser storage."); }
    const tree = taskTree(snapshot);
    const { rows, remaining, excluded: omitted } = planDay(snapshot, date.value, now, skipped, edits);
    for (const id of edits.keys()) {
      if (!rows.some(r => r.task.id === id && r.edited)) {
        edits.delete(id);
        message += " A changed or unavailable edit was cleared. Review the refreshed times.";
      }
    }
    $("daily-count").textContent = (rows.length ? rows.length + (rows.length === 1 ? " proposal" : " proposals")
      : "No proposals for this day") + " · " + remaining + " waiting";
    excluded.hidden = !omitted.length;
    excluded.querySelector("summary").textContent = "Not proposed (" + omitted.length + ")";
    excluded.querySelector("ul").replaceChildren(...omitted.map(({ task, reason }) => {
      const item = document.createElement("li");
      item.textContent = tree.title(task) + " — " + reason;
      return item;
    }));
    const checks = [];
    $("daily-reset").hidden = !edits.size;
    for (const row of rows) {
      const { task, block } = row;
      const card = $("daily-card").content.firstElementChild.cloneNode(true);
      const [when, time] = card.querySelectorAll("input");
      const [approve, skip] = card.querySelectorAll("button");
      const output = card.querySelector("output");
      card.setAttribute("aria-label", tree.title(task));
      card.querySelector("h3").textContent = tree.title(task);
      card.querySelector("p").textContent = (block ? row.issue + " · Replace block on " + block.date + " at " + clock(block.start)
        : "Unscheduled") + " · Due " + task.deadline + " · " +
        (task.priority ? task.priority + " priority" : "No priority") + " · " + task.duration + " min";
      const reason = card.querySelector("small");
      reason.textContent = row.edited ? "Your edited time" : task.priority === "high"
        ? "First free start after calendar blocks and reservations."
        : "First free quarter-hour start, or the earliest fit if none.";
      when.min = date.min;
      when.max = task.deadline;
      when.value = row.slot.date;
      time.value = clock(row.slot.start);
      checks.push(() => {
        const error = dayProblem(snapshot, row, rows, new Date());
        output.textContent = error || "Ends " + clock(row.slot.start + task.duration);
        output.classList.toggle("invalid", !!error);
        approve.disabled = !!error;
      });
      when.oninput = time.oninput = () => {
        row.slot = { date: when.value, start: minutes(time.value) };
        edits.set(task.id, row.slot);
        $("daily-reset").hidden = false;
        reason.textContent = "Your edited time";
        checks.forEach(check => check());
      };
      skip.onclick = () => {
        skipped.add(task.id);
        edits.delete(task.id);
        refresh("Skipped " + task.action + " for this session.");
      };
      approve.onclick = () => {
        try {
          let next;
          apply(state => (next = approveDay(state, row, rows, new Date())));
          edits.delete(task.id);
          receipt(row, next.blocks.find(b => b.taskId === task.id));
          refresh("Scheduled " + task.action + ".");
        } catch (error) {
          approve.disabled = true;
          report(error.message + " Refresh to review current availability.");
        }
      };
      list.append(card);
    }
    checks.forEach(check => check());
    if (message) report(message);
    else status.textContent = "";
  }

  panel.ontoggle = () => {
    if (!panel.open) return;
    const now = new Date();
    if (!date.value || date.value < day(now)) date.value = day(now, now.getHours() >= 20 ? 1 : 0);
    refresh();
  };
  date.onchange = () => {
    const changed = edits.size;
    edits.clear();
    refresh(changed ? "New day selected. Unsaved edits were cleared." : "");
  };
  $("daily-reset").onclick = () => {
    edits.clear();
    refresh("Edits discarded.");
  };
  $("daily-refresh").onclick = () => refresh("Availability refreshed.");
  return () => {
    panel.open = false;
    skipped.clear();
    edits.clear();
    list.replaceChildren();
    $("daily-history").replaceChildren();
  };
}
