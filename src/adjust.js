import { taskTree } from "./subtasks.js";
import { clock, durationOK, fits, schedule, validDeadline } from "./domain.js";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const range = ({ date, start, duration }) => date + " · " + clock(start) + "–" + clock(start + duration);

export function issue(state, source, target) {
  const { task, ...block } = source;
  const tasks = state.tasks.filter(t => t.id === task.id);
  const links = state.blocks.filter(b => b.taskId === task.id);
  if (links.length > 1) return "Multiple blocks share this task. Review the links before changing it.";
  if (!task.id || tasks.length !== 1 || !same(tasks[0], task) || !same(links[0], block))
    return "This block or task changed. Reload Calendar and try again.";
  const tree = taskTree(state);
  if (tree.archived(task) || (task.parentId && tree.root(task).done))
    return "Restore or reopen the parent first.";
  if (task.done && task.repeat) return "Completed occurrences are read-only.";
  if (state.focus?.active?.taskId === task.id) return "Finish Focus before changing this block.";
  const { date, start, duration } = target;
  if (!validDeadline(date) || !validDeadline(block.date)) return "Choose a valid date.";
  if (!durationOK(duration) || !durationOK(task.duration)) return "Use a duration of 5–180 minutes.";
  if (!fits([], start, duration) || !fits([], block.start, task.duration))
    return "Keep the whole block within 08:00–20:00.";
  if (task.deadline && (!validDeadline(task.deadline) || date > task.deadline))
    return "Choose a day on or before the deadline (" + task.deadline + ").";
  if (!fits(schedule(state, date, task.id), start, duration)) return "Overlaps another block. Try a free time.";
  return "";
}

export function changeSlot(state, source, target) {
  const reason = issue(state, source, target);
  if (reason) throw Error(reason);
  const { date, start, duration } = target;
  const id = source.task.id;
  return {
    ...state,
    blocks: state.blocks.map(b => b.taskId === id ? { ...b, date, start } : b),
    tasks: state.tasks.map(t => t.id === id ? { ...t, duration } : t),
  };
}

export function adjustments(read, apply) {
  const get = name => document.getElementById("adjust-" + name);
  const review = get("review"), tip = get("tip"), undo = get("undo");
  const surface = document.getElementById("surface");
  const ghost = document.createElement("div");
  ghost.className = "adjust-ghost";
  let drag, pending, last, frame;

  function cancel() {
    cancelAnimationFrame(frame);
    drag = null;
    ghost.remove();
    tip.hidden = true;
  }

  function commit(edit, restoring) {
    const { source, target } = edit;
    try {
      apply(state => changeSlot(state, source, target));
    } catch (error) {
      get(restoring ? "status" : "check").textContent = error.message;
      return;
    }
    const { date, start, duration } = target;
    last = restoring ? null : {
      source: { ...source, date, start, task: { ...source.task, duration } },
      target: { date: source.date, start: source.start, duration: source.task.duration },
    };
    undo.hidden = !last;
    get("status").textContent = (restoring ? "Restored " : "Saved ") + range(target);
    review.close();
    const card = [...surface.querySelectorAll(".timed")].find(c => c.dataset.blockTask === source.task.id);
    if (card) {
      surface.scrollLeft = card.parentElement.offsetLeft - document.getElementById("cal-grid").offsetLeft - 62;
      card.focus({ preventScroll: true });
    }
  }

  undo.onclick = () => { if (last) commit(last, true); };
  get("cancel").onclick = () => review.close();
  get("confirm").onclick = () => {
    if (!pending || !review.open) return;
    const edit = pending;
    pending = null;
    get("confirm").disabled = true;
    commit(edit, false);
  };
  window.addEventListener("keydown", e => {
    if (e.key === "Escape") cancel();
  });
  window.addEventListener("blur", cancel);
  window.addEventListener("hashchange", () => { cancel(); review.close(); });

  function preview(e) {
    const { source, y, resize, column } = drag;
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest(".cal-col");
    if (!hit || (resize && hit !== column)) {
      ghost.remove();
      tip.textContent = "Release outside to cancel";
      return;
    }
    const delta = Math.round((e.clientY - y) * (720 / 5) / column.getBoundingClientRect().height) * 5;
    const target = {
      date: hit.dataset.date,
      start: source.start + (resize ? 0 : delta),
      duration: source.task.duration + (resize ? delta : 0),
    };
    const reason = issue(read(), source, target);
    ghost.style.top = (target.start - 480) / 720 * 100 + "%";
    ghost.style.height = Math.max(5, target.duration) / 720 * 100 + "%";
    ghost.classList.toggle("invalid", !!reason);
    hit.append(ghost);
    tip.textContent = (target.duration <= 0 ? target.date + " · " + clock(target.start) : range(target)) + " · " + (reason || "Available · Release to review");
    if (target.date === source.date && !delta) return;
    return { source, target, reason };
  }

  function follow(e) {
    preview(e);
    if (drag.resize) return;
    const { left, right } = surface.getBoundingClientRect();
    const x = e.clientX;
    const step = x > right - 24 && x < right ? 5 : x > left + 62 && x < left + 86 ? -5 : 0;
    if (!step || !document.elementFromPoint(x, e.clientY)?.closest(".cal-col")) return;
    const before = surface.scrollLeft;
    surface.scrollLeft += step;
    if (before !== surface.scrollLeft) frame = requestAnimationFrame(() => follow(e));
  }

  function attach(card, source) {
    source = structuredClone(source);
    let suppress = false;
    for (const resize of [false, true]) {
      const grip = document.createElement("span");
      grip.className = resize ? "grip resize" : "grip move";
      grip.textContent = resize ? "↕" : "✥";
      grip.title = resize ? "Drag to change the end time" : "Drag to move";
      grip.setAttribute("aria-hidden", "true");
      card.append(grip);
    }
    card.addEventListener("click", e => {
      if (suppress && e.detail) e.stopImmediatePropagation();
    }, true);
    card.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0 || drag) return;
      suppress = false;
      if (e.pointerType === "touch" && !e.target.closest(".grip")) return;
      card.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, source, x: e.clientX, y: e.clientY,
        resize: e.target.matches(".resize"), column: card.parentElement };
    };
    card.onpointermove = e => {
      if (drag?.id !== e.pointerId) return;
      if (!suppress && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
      suppress = true;
      tip.hidden = false;
      tip.style.top = e.clientY > innerHeight / 2 ? "20px" : "auto";
      cancelAnimationFrame(frame);
      follow(e);
    };
    card.onpointercancel = card.onlostpointercapture = cancel;
    card.onpointerup = e => {
      if (drag?.id !== e.pointerId) return;
      const resize = drag.resize;
      pending = suppress && preview(e);
      cancel();
      if (!pending) return;
      get("heading").textContent = resize ? "Resize block?" : "Move block?";
      get("name").textContent = source.task.action;
      get("times").textContent = range({ ...source, duration: source.task.duration }) + "\n→ " + range(pending.target);
      get("check").textContent = pending.reason || (resize
        ? "Available · Task duration will change to " + pending.target.duration + " min."
        : "Available · Duration stays at " + source.task.duration + " min.");
      get("confirm").disabled = !!pending.reason;
      review.showModal();
    };
  }
  return { attach, cancel };
}
