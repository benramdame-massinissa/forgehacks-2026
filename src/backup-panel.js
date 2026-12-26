import { goals } from "./goals.js";
import { exportFile, importFile, maxBytes, parseWorkspace } from "./backup.js";
import { inDemo, readCurrent, replaceCurrent, VerificationError } from "./storage.js";
import { day } from "./domain.js";

function counts(data) {
  const allGoals = goals(data);
  return {
    "PARA elements": data.elements.length,
    "Notes": data.notes?.length ?? 0,
    "Tags": data.tags?.length ?? 0,
    "Tasks": data.tasks.length,
    "Subtasks included": data.tasks.filter(t => t.parentId).length,
    "Archived families": data.tasks.filter(t => t.familyArchived).length,
    "Repeating tasks": data.tasks.filter(t => t.repeat && !t.done).length,
    "Reminders": data.reminders?.length ?? 0,
    "Calendar blocks": data.blocks.length,
    "Focus sessions": data.focus?.sessions.length ?? 0,
    "Active timers": Number(!!data.focus?.active),
    "Cycle vision": Number(!!data.cycle?.vision),
    "Goals": allGoals.length,
    "Archived goals": allGoals.filter(g => g.archived).length,
    "Milestones": allGoals.reduce((n, g) => n + (g.milestones?.length ?? 0), 0),
    "Saved reviews": data.reviews?.length ?? 0,
    "Field guides": Number(!!data.guide),
  };
}

export function backupPanel($, refresh) {
  const workspace = inDemo ? "demo" : "personal";
  const target = inDemo ? "Demo" : "Personal";
  const dialog = $("backup"), picker = $("backup-file"), review = $("backup-review");
  const title = $("backup-title"), status = $("backup-status"), error = $("backup-error");
  const confirm = $("backup-confirm"), cancel = $("backup-cancel");
  let pending, snapshot, generation = 0;

  function report(e) {
    status.textContent = "";
    error.textContent = e.name === "Error" ? e.message : "Cannot access the file or browser storage.";
  }

  function download(previous) {
    try {
      const json = exportFile(previous ? snapshot.before : readCurrent(), workspace);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      link.download = "sophia-" + workspace + (previous ? "-previous-" : "-") + day() + "-" + crypto.randomUUID().slice(0, 8) + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      error.textContent = "";
      status.textContent = "Download requested. Keep this unencrypted file private.";
    } catch (e) { report(e); }
  }

  function reset() {
    generation++;
    picker.value = "";
    pending = null;
    status.textContent = error.textContent = "";
    title.textContent = "Export & import";
    $("backup-tools").hidden = false;
    $("backup-snapshot").hidden = !snapshot;
    $("backup-choose").hidden = !!snapshot;
    review.hidden = true;
    cancel.textContent = "Close";
    $("backup-open").textContent = snapshot ? "Export & rollback" : "Export & import";
  }

  function preview(before, after, source, rollback = false) {
    const current = counts(parseWorkspace(before));
    const incoming = counts(parseWorkspace(after));
    const rows = $("backup-rows");
    rows.replaceChildren();
    for (const [label, count] of Object.entries(current)) {
      if (!count && !incoming[label] && ["Saved reviews", "Cycle vision", "Archived goals", "Milestones", "Reminders", "Subtasks included", "Archived families"].includes(label)) continue;
      const row = rows.insertRow();
      const heading = document.createElement("th");
      heading.scope = "row";
      heading.textContent = label;
      row.append(heading);
      row.insertCell().textContent = count;
      row.insertCell().textContent = incoming[label];
      if (count !== incoming[label]) row.className = "changed";
    }
    $("backup-source").textContent = source;
    $("backup-column").textContent = rollback ? "Previous" : "File";
    title.textContent = rollback ? "Review rollback" : "Review import";
    $("backup-warning").textContent = "This replaces only your " + target + " workspace and clears unsaved drafts. " +
      (rollback ? "The imported version will be removed." : "A temporary copy lets you roll back until your next edit, reload or workspace switch.");
    status.textContent = error.textContent = "";
    $("backup-tools").hidden = true;
    review.hidden = false;
    cancel.textContent = "Cancel";
    confirm.textContent = rollback ? "Restore " + target : "Replace " + target;
    pending = { before, after, rollback };
    title.focus();
    dialog.scrollTop = 0;
  }

  $("backup-target").textContent = target + " workspace";
  $("backup-open").onclick = () => {
    reset();
    dialog.showModal();
  };
  // The close event is queued. A fast keyboard reopen may have already
  // started a fresh preview by the time the earlier event arrives.
  dialog.onclose = () => { if (!dialog.open) reset(); };
  cancel.onclick = () => dialog.close();
  $("backup-download").onclick = () => download(false);
  $("backup-previous").onclick = () => download(true);
  $("backup-rollback").onclick = () => {
    try {
      if (snapshot.expired || snapshot.after !== readCurrent())
        throw Error("Workspace changed. Rollback expired. You can still download the previous copy.");
      preview(snapshot.after, snapshot.before, "Snapshot from before this import", true);
    } catch (e) { report(e); }
  };
  $("backup-pick").onclick = () => picker.click();
  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file || snapshot || !dialog.open) return;
    reset();
    const request = generation;
    try {
      if (file.size > maxBytes) throw Error("File too large. Choose a JSON file up to 5 MiB.");
      const before = readCurrent();
      status.textContent = "Checking file…";
      const bytes = await file.arrayBuffer();
      if (request !== generation || !dialog.open) return;
      let json;
      try { json = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
      catch { throw Error("Choose a UTF-8 JSON file."); }
      const { workspace: source, data } = importFile(json);
      const after = JSON.stringify(data);
      preview(before, after, file.name + " · " + source + " workspace · v1");
    } catch (e) {
      if (request === generation) report(e);
    }
  };

  confirm.onclick = () => {
    if (!pending || !dialog.open) return;
    const { before, after, rollback } = pending;
    let saved;
    try {
      // Keep the original in memory even if read-back fails after setItem.
      saved = replaceCurrent(before, after);
    } catch (e) {
      if (!rollback && e instanceof VerificationError) snapshot = { before, after };
      reset();
      report(e);
      cancel.focus();
      return;
    }
    if (before === after) {
      reset();
      status.textContent = "Already identical. Nothing changed.";
      cancel.focus();
      return;
    }
    snapshot = rollback ? null : { before, after };
    reset();
    refresh(saved);
    title.textContent = rollback ? "Workspace restored" : "Import complete";
    status.textContent = target + " workspace " + (rollback ? "restored." : "replaced. Your previous copy is available below.");
    title.focus();
    dialog.scrollTop = 0;
  };

  // Invalidate even if a later edit happens to restore identical bytes.
  return () => {
    if (snapshot) snapshot.expired = true;
    if (dialog.open) {
      reset();
      error.textContent = "Workspace changed. Review the current workspace first.";
      cancel.focus();
    }
  };
}
