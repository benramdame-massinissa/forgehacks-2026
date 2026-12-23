import { checkFiling, destinations, localFiling, moveNote } from "./filing.js";
import { checkInput } from "./note-plan.js";
import { load } from "./storage.js";

const label = e => e.group + " · " + e.name;

export function filingPanel($, current, persist, reveal) {
  const panel = $("filing"), status = $("file-status"), select = $("file-target");
  const ai = $("file-ai"), next = $("file-next"), undo = $("undo-file");
  const approve = $("file-approve"), options = $("file-options");
  let session;
  $("dismiss-file").onclick = $("file-reject").onclick = () => panel.close();

  return (note, owner) => {
    const token = session = {};
    panel.showModal();
    panel.scrollTop = 0;
    options.hidden = undo.hidden = true;
    status.textContent = "";
    $("file-title").textContent = note.title;
    $("file-excerpt").textContent = note.body;
    $("file-source").textContent = "Filed in " + label(owner);
    let input;
    try {
      input = destinations(load(localStorage, false), note);
    } catch (error) {
      status.textContent = error.message;
      return;
    }
    const { catalog } = input;
    if (!catalog.length) {
      status.textContent = "Create or restore another active PARA notebook to move this note.";
      return;
    }
    options.hidden = false;
    select.replaceChildren(...catalog.map(e => new Option(label(e), e.id)));
    let remaining = catalog;
    let mode;
    function busy(value) {
      ai.disabled = select.disabled = approve.disabled = value;
      next.disabled = value || !remaining.length;
    }
    function suggest(result, source, candidates) {
      mode = source;
      const match = catalog.find(e => e.id === result.elementId);
      remaining = candidates.filter(e => e !== match);
      $("file-mode").textContent = source === "ai" ? "AI suggestion · OpenAI" : "Offline suggestion · Keyword rules";
      $("file-match").textContent = label(match);
      $("file-reason").textContent = result.reason;
      select.value = match.id;
      ai.textContent = source === "ai" ? "Use offline rules" : "Ask AI";
      next.textContent = source === "ai" ? "Ask AI again" : "Another suggestion";
      status.textContent = "";
      busy(false);
    }
    async function propose(source, candidates = remaining) {
      const request = { ...input, catalog: candidates };
      if (source === "local") return suggest(localFiling(request), source, candidates);
      busy(true);
      status.textContent = "Checking the selected note…";
      try {
        checkInput(request);
        const latest = destinations(load(localStorage, false), note);
        if (JSON.stringify(latest.catalog) !== JSON.stringify(catalog))
          throw Error("Notebook list changed. Reopen this note before asking AI.");
        const response = await fetch("/api/file-note", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request), signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw Error(response.headers.get("X-Proposal-Reason") === "ai-unconfigured"
          ? "AI is not configured." : "AI unavailable.");
        const result = checkFiling(await response.json(), candidates);
        if (session === token && panel.open) suggest(result, source, candidates);
      } catch (error) {
        if (session !== token || !panel.open) return;
        busy(false);
        status.textContent = (error.name === "Error" ? error.message : "AI unavailable.") +
          " Keep the current suggestion or choose manually.";
      }
    }
    ai.onclick = () => propose(mode === "ai" ? "local" : "ai", catalog);
    next.onclick = () => propose(mode);
    propose("local");

    function commit(original, target, reversing) {
      try {
        persist(state => moveNote(state, original, target));
      } catch (error) {
        status.textContent = (reversing ? "Cannot undo. " : "Cannot move. ") +
          (error.name === "Error" ? error.message : "Check browser storage.");
        return;
      }
      options.hidden = true;
      reveal(target, original.id);
      const moved = current().notes.find(n => n.id === original.id);
      $("file-source").textContent = "Filed in " + label(target);
      status.textContent = (reversing ? "Restored to " : "Moved to ") + label(target) + ".";
      undo.hidden = reversing;
      undo.onclick = () => commit(moved, owner, true);
      (reversing ? $("dismiss-file") : undo).focus();
    }
    approve.onclick = () => commit(note, catalog.find(e => e.id === select.value), false);
  };
}
