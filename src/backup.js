import { checkGoals } from "./goals.js";
import { checkReminders } from "./reminders.js";
import { checkFamilies } from "./subtasks.js";
import { tagIndex } from "./tags.js";
import { activeGroups, durationOK, fits, nextDate, normalizeFocus, priorities, validDeadline } from "./domain.js";
import { lessons, resourceId } from "./guide.js";

export const maxBytes = 5 * 1024 * 1024;
const text = value => typeof value === "string" && value.trim().length > 0;
const timestamp = n => Number.isSafeInteger(n) && Number.isFinite(new Date(n).getTime());
const unique = values => new Set(values).size === values.length;
const lesson = n => Number.isInteger(n) && n >= 0 && n < lessons.length;

function check(ok, message) {
  if (!ok) throw Error(message);
}

// Permit only fields Sophia writes, including inside nested records. Never
// silently discard unfamiliar data, even when exporting an older planner.
function fields(record, label, allowed, flags = []) {
  check(record && typeof record === "object" && !Array.isArray(record) &&
    Object.keys(record).every(k => allowed.includes(k) || flags.includes(k)) &&
    flags.every(k => !(k in record) || typeof record[k] === "boolean"),
  "Invalid or unsupported fields in " + label + ".");
}

function identify(map, item, label) {
  check(typeof item.id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(item.id), "Invalid " + label + " ID.");
  check(!map.has(item.id), "Duplicate " + label + " ID.");
  map.set(item.id, item);
}

function checkSeries(tasks) {
  const successors = new Map();
  for (const t of tasks.values()) {
    if ("repeat" in t) {
      fields(t.repeat, "repeat rule", ["frequency", "weekdays", "calendar", "until"]);
      nextDate(t.deadline, t.repeat);
      check(!t.stopped && unique(t.repeat.weekdays) &&
        (t.repeat.frequency === "weekly" || !t.repeat.weekdays.length), "Invalid repeat rule.");
    }
    if (!("previousId" in t || "seriesId" in t)) continue;
    const prev = tasks.get(t.previousId);
    const root = tasks.get(t.seriesId);
    check(prev?.done && prev.repeat && (t.repeat || t.stopped) && root && !root.previousId &&
      (prev.seriesId ?? prev.id) === root.id && !successors.has(prev.id) &&
      nextDate(prev.deadline, prev.repeat), "Invalid recurrence link or duplicate successor.");
    successors.set(prev.id, t.id);
  }
  // Walk each chain once. A closed cycle can have valid local links but no root.
  let reached = 0;
  for (const t of tasks.values()) {
    if (t.previousId) continue;
    for (let id = t.id; successors.has(id); id = successors.get(id)) reached++;
  }
  check(reached === successors.size, "Circular recurrence links.");
}

function checkFocus(focus, tasks) {
  fields(focus, "Focus", ["active", "sessions"]);
  check(Array.isArray(focus.sessions), "Invalid Focus history.");
  const sessions = new Map();
  function session(s, finished) {
    const keys = ["id", "taskId", "startedAt", "plannedMinutes"];
    if (finished) keys.push("endedAt", "actualSeconds", "outcome");
    fields(s, "Focus session", keys);
    identify(sessions, s, "Focus session");
    check(tasks.has(s.taskId), "Focus session refers to a missing task.");
    if (finished) check(Date.parse(s.endedAt) >= Date.parse(s.startedAt), "Invalid Focus dates.");
  }
  focus.sessions.forEach(s => session(s, true));
  if (focus.active !== null) session(focus.active, false);
  // Normal loading can drop invalid sessions. Reject any such loss here.
  const clean = normalizeFocus(focus);
  check(clean.active === focus.active && clean.sessions.length === focus.sessions.length,
    "Invalid Focus time, outcome or duration.");
}

export function validateWorkspace(data, { localReview = false } = {}) {
  fields(data, "workspace", ["reviews", "reminders", "tags", "elements", "tasks", "notes", "blocks", "focus", "onboarding", "goal", "cycle", "guide"]);
  const { elements, notes = [], tasks, blocks, focus, goal, guide, onboarding } = data;
  check([elements, notes, tasks, blocks].every(Array.isArray), "Expected lists of PARA elements, tasks, notes and blocks.");
  const owners = new Map(), sources = new Map(), work = new Map(), blockIds = new Map();
  for (const e of elements) {
    fields(e, "PARA element", ["id", "name", "group"], ["archived"]);
    identify(owners, e, "PARA element");
    check(text(e.name) && e.name.length <= 80 && [...activeGroups, "Archives"].includes(e.group),
      "Invalid PARA name or group.");
  }
  for (const n of notes) {
    fields(n, "note", ["tagIds", "id", "title", "body", "elementId", "createdAt", "updatedAt", "filingRevision"]);
    identify(sources, n, "note");
    check(owners.has(n.elementId), "Note refers to a missing PARA element.");
    check(text(n.title) && !/[\r\n]/.test(n.title) && text(n.body), "Invalid note title or body.");
    check(timestamp(n.createdAt) && timestamp(n.updatedAt) && n.updatedAt >= n.createdAt &&
      (!("filingRevision" in n) || (Number.isSafeInteger(n.filingRevision) && n.filingRevision >= 0)),
    "Invalid note dates or revision.");
  }
  for (const t of tasks) {
    fields(t, "task", ["parentId", "familyArchived", "tagIds", "id", "elementId", "action", "duration", "priority", "deadline", "repeat",
      "previousId", "seriesId", "planWarning", "sourceNoteId", "sourceRevision", "sourceAction"],
    ["done", "stopped", "example"]);
    identify(work, t, "task");
    check(owners.has(t.elementId), "Task refers to a missing PARA element.");
    check(text(t.action) && durationOK(t.duration) && typeof t.done === "boolean" &&
      (!("priority" in t) || priorities.includes(t.priority)) &&
      (!("deadline" in t) || validDeadline(t.deadline)) &&
      (!("planWarning" in t) || text(t.planWarning)), "Invalid task, duration, priority or deadline.");
    if ("sourceNoteId" in t || "sourceRevision" in t || "sourceAction" in t) {
      const note = sources.get(t.sourceNoteId);
      check(note && text(t.sourceAction) && timestamp(t.sourceRevision) &&
        t.sourceRevision >= note.createdAt && t.sourceRevision <= note.updatedAt,
      "Missing source note or invalid source revision.");
    }
  }
  tagIndex(data);
  checkSeries(work);
  checkFamilies(data);
  const booked = new Set();
  for (const b of blocks) {
    fields(b, "Calendar block", ["id", "taskId", "date", "start"]);
    if ("id" in b) identify(blockIds, b, "block");
    const task = work.get(b.taskId);
    check(task && !booked.has(b.taskId), "Missing task or duplicate Calendar link.");
    booked.add(b.taskId);
    check(validDeadline(b.date) && fits([], b.start, task.duration), "Invalid Calendar date or time.");
  }
  checkReminders(data);
  const sorted = [...blocks].sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  sorted.forEach((b, i) => {
    const prev = sorted[i - 1];
    check(prev?.date !== b.date || prev.start + work.get(prev.taskId).duration <= b.start,
      "Overlapping Calendar blocks.");
  });
  if ("reviews" in data) {
    check(Array.isArray(data.reviews), "Invalid review history.");
    for (const review of data.reviews) {
      fields(review, "review", ["kind", "date", "items"]);
      check(["day", "week", "month"].includes(review.kind) && validDeadline(review.date) &&
        Array.isArray(review.items), "Invalid review date or type.");
      // Receipts describe historical choices. A note can subsequently be deleted.
      for (const item of review.items) {
        fields(item, "review item", ["text", "taskId", "noteId", "revision"]);
        const id = v => typeof v === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(v);
        check(text(item.text) && (!("taskId" in item) || id(item.taskId)) &&
          ("noteId" in item || "revision" in item ? review.kind === "week" &&
            !("taskId" in item) && id(item.noteId) && timestamp(item.revision) : true),
        "Invalid review item.");
      }
    }
  }
  if ("focus" in data) checkFocus(focus, work);
  // Legacy local goals may have no deadline. Keep the stricter file contract
  // on both export and import without inventing a date during a review.
  checkGoals(data, !(localReview && goal && !("endDate" in goal)));
  if ("onboarding" in data)
    check(onboarding === (goal ? "confirmed" : "dismissed"), "Invalid onboarding status or missing goal.");
  if ("guide" in data) {
    fields(guide, "guide", ["started", "index", "done"], ["open", "saved"]);
    check(validDeadline(guide.started) && lesson(guide.index) && Array.isArray(guide.done) &&
      guide.done.every(lesson) && unique(guide.done) && (!guide.saved || owners.has(resourceId)),
    "Invalid guide progress or missing guide resource.");
  }
  return data;
}

export function parseWorkspace(raw) {
  let data;
  try { data = JSON.parse(raw); }
  catch { throw Error("The saved workspace is unreadable. Check browser storage."); }
  return validateWorkspace(data);
}

export function exportFile(raw, workspace) {
  const json = JSON.stringify({ schema: "sophia.v1", version: 1, workspace, data: parseWorkspace(raw) });
  check(new Blob([json]).size <= maxBytes, "Workspace exceeds the 5 MiB file limit.");
  return json;
}

export function importFile(json) {
  let file;
  try { file = JSON.parse(json); }
  catch { throw Error("Invalid JSON. Choose an intact Sophia export."); }
  fields(file, "backup", ["schema", "version", "workspace", "data"]);
  check(file.schema === "sophia.v1" && file.version === 1, "Unsupported schema or version. Choose a Sophia v1 export.");
  check(["demo", "personal"].includes(file.workspace), "Unknown source workspace.");
  validateWorkspace(file.data);
  return file;
}
