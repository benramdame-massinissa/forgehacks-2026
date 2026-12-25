import { taskTree } from "./subtasks.js";
import { clock, day, minutes } from "./domain.js";
import { candidates, confirmSlot, problem, suggest, undoSlot } from "./replan.js";

export function planningPanel($, read, apply) {
  const panel = $("replan");
  const select = $("replan-task");
  const date = $("replan-date");
  const time = $("replan-time");
  const confirm = $("replan-confirm");
  const feedback = $("replan-feedback");
  const receipt = $("replan-receipt");
  const result = $("replan-result");
  const undo = $("replan-undo");
  let choices, choice, snapshot, last;

  undo.onclick = () => {
    try {
      apply(state => undoSlot(state, last));
      result.textContent = "Previous schedule restored.";
    } catch (error) {
      result.textContent = "Cannot undo. " + error.message;
    }
    last = null;
    undo.hidden = true;
    panel.querySelector("summary").focus();
  };

  function preview() {
    const slot = { date: date.value, start: minutes(time.value) };
    const error = problem(snapshot, choice, slot);
    confirm.disabled = Boolean(error);
    feedback.classList.toggle("invalid", Boolean(error));
    feedback.textContent = error || "Available · Ends at " + clock(slot.start + choice.task.duration);
    return slot;
  }

  function propose() {
    choice = choices[select.selectedIndex];
    const { task, block, issue } = choice;
    const now = new Date();
    const today = day(now);
    const due = task.deadline;
    const slot = suggest(snapshot, choice, now);
    $("replan-title").textContent = taskTree(snapshot).title(task);
    $("replan-current").textContent = [issue || "Scheduled",
      block && block.date + " at " + clock(block.start), task.duration + " min",
      task.priority && task.priority + " priority", due && "Due " + due].filter(Boolean).join(" · ");
    const rule = task.priority === "high" ? "High priority gets the earliest free start."
      : "On the first free day, quarter-hour starts come first.";
    $("replan-reason").textContent = due < today ? "Deadline passed. No free slot remains. Edit the deadline in Todo to try again."
      : slot ? rule + " Checked all calendar blocks within 08:00–20:00."
      : "No free alternative by the deadline. Free up a block or edit the task in Todo.";
    date.min = today;
    date.max = due;
    date.disabled = time.disabled = due < today;
    date.value = slot?.date || "";
    time.value = slot ? clock(slot.start) : "";
    preview();
  }

  function refresh() {
    const id = select.value;
    try {
      snapshot = read();
      choices = candidates(snapshot);
      $("replan-form").hidden = !choices.length;
      $("replan-empty").hidden = Boolean(choices.length);
      const tree = taskTree(snapshot);
      select.replaceChildren(...choices.map(({ task, issue }) =>
        new Option((issue ? issue + " · " : "") + tree.title(task), task.id)));
      if (choices.some(c => c.task.id === id)) select.value = id;
      if (choices.length) propose();
    } catch {
      $("replan-form").hidden = true;
      receipt.hidden = false;
      result.textContent = "Cannot read planner. Check browser storage.";
    }
  }

  panel.ontoggle = () => {
    select.replaceChildren();
    if (panel.open) {
      last = null;
      receipt.hidden = undo.hidden = true;
      refresh();
    }
  };
  select.onchange = propose;
  date.oninput = time.oninput = preview;
  $("replan-refresh").onclick = refresh;
  $("replan-dismiss").onclick = () => {
    panel.open = false;
    panel.querySelector("summary").focus();
  };
  confirm.onclick = () => {
    const slot = preview();
    if (confirm.disabled) return;
    try {
      let next;
      apply(state => {
        next = confirmSlot(state, choice, slot);
        return next;
      });
      last = { ...choice, applied: next.blocks.find(b => b.taskId === choice.task.id) };
      const originalError = choice.block && problem(next, { task: choice.task }, choice.block);
      undo.hidden = Boolean(originalError);
      receipt.hidden = false;
      confirm.disabled = true;
      panel.open = false;
      result.textContent = choice.task.action + " scheduled for " + slot.date + " at " + clock(slot.start) + "." +
        (originalError ? " Undo unavailable. " + originalError : "");
      panel.querySelector("summary").focus();
    } catch (error) {
      feedback.textContent = error.name === "Error" ? error.message : "Cannot save. Check browser storage.";
      feedback.classList.add("invalid");
      confirm.disabled = true;
    }
  };
}
