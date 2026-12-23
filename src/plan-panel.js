import { clock, minutes } from "./domain.js";
import { load } from "./storage.js";
import { firstSlot } from "./proposal.js";
import { approve, checkInput, checkPlan, context, offline, suggestSlots } from "./note-plan.js";

const latest = () => load(localStorage, false);
const message = error => error.name === "Error" ? error.message : "Check planner storage and retry.";

async function generate(input) {
  try {
    const response = await fetch("/api/note-plan", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input), signal: AbortSignal.timeout(10000),
    });
    if (response.ok) return await response.json();
    if (response.headers.get("X-Proposal-Reason") === "ai-unconfigured") return null;
  } catch {
    // Don't expose provider or transport details.
  }
  throw Error("Generation failed. Retry or preview offline.");
}

export function planPanel($, persist) {
  const panel = $("note-plan"), cards = $("plan-cards"), status = $("plan-status");
  const live = $("generate-plan"), local = $("offline-plan");
  let session;
  $("exit-plan").onclick = () => panel.close();
  panel.onclose = () => {
    session = null;
    cards.replaceChildren();
  };

  function card(note, draft, catalog, index) {
    const form = $("action-card").content.firstElementChild.cloneNode(true);
    const fields = form.elements, output = form.querySelector("output");
    form.querySelector("small").textContent = "Action " + (index + 1) + "   /   From your note";
    form.querySelector("blockquote").textContent = draft.quote;
    for (const e of catalog) fields.elementId.add(new Option(e.group + " · " + e.name, e.id));
    for (const key of ["action", "elementId", "duration", "deadline", "priority"])
      fields[key].value = draft[key];

    function setSlot(slot) {
      output.textContent = slot ? "" : "No free time today or tomorrow. Pick another day.";
      if (!slot) return;
      fields.date.value = slot.date;
      fields.start.value = clock(slot.start);
    }
    setSlot(draft.slot);
    form.querySelector(".find-slot").onclick = () => {
      if (!fields.duration.reportValidity()) return;
      try {
        setSlot(firstSlot(latest(), fields.duration.valueAsNumber, new Date()));
      } catch (error) { output.textContent = message(error); }
    };

    function finish(text) {
      form.replaceChildren(output);
      output.textContent = text;
      output.tabIndex = -1;
      output.focus({ preventScroll: true });
    }
    form.querySelector(".reject").onclick = () => finish("Rejected · Nothing saved");
    form.onsubmit = event => {
      event.preventDefault();
      const edit = {
        action: fields.action.value, elementId: fields.elementId.value,
        duration: fields.duration.valueAsNumber, deadline: fields.deadline.value,
        priority: fields.priority.value,
        slot: { date: fields.date.value, start: minutes(fields.start.value) },
      };
      try {
        persist(state => approve(state, note, draft.action, edit));
        finish("Scheduled · " + edit.action + " · " + edit.slot.date + " at " + clock(edit.slot.start));
      } catch (error) { output.textContent = message(error); }
    };
    return form;
  }

  return selected => {
    const note = structuredClone(selected);
    const token = session = Symbol();
    $("source-name").textContent = note.title;
    $("source-body").textContent = note.body;
    $("source-catalog").textContent = "";
    $("plan-mode").textContent = "Action review";
    cards.replaceChildren();
    live.disabled = local.disabled = false;
    $("plan-choices").hidden = false;
    status.textContent = "Review up to five actions here. Edit the details and approve each one to add a task and calendar block. Closing discards unsaved drafts.";
    panel.showModal();
    panel.scrollTop = 0;
    try {
      const input = context(latest(), note);
      $("source-catalog").textContent = JSON.stringify(input.catalog, null, 2);
      checkInput(input);
      async function review(remote) {
        live.disabled = local.disabled = true;
        status.textContent = "Preparing actions…";
        try {
          if (JSON.stringify(context(latest(), note)) !== JSON.stringify(input))
            throw Error("Catalog changed. Reopen this panel before generating.");
          const result = remote ? await generate(input) : offline(input, note.elementId);
          if (!panel.open || session !== token) return;
          if (!result) throw Error("OpenAI is not configured. Preview offline or add tasks manually.");
          const actions = checkPlan(result, input);
          const state = latest();
          const active = context(state, note).catalog;
          if (actions.some(a => !active.some(e => e.id === a.elementId)))
            throw Error("A destination was archived or removed. Reopen this panel and retry.");
          const drafts = suggestSlots(state, note, actions, new Date());
          $("plan-mode").textContent = remote ? "OpenAI suggestions" : "Offline preview — rules, not live AI";
          cards.replaceChildren(...drafts.map((d, i) => card(note, d, input.catalog, i)));
          $("plan-choices").hidden = drafts.length > 0;
          status.textContent = drafts.length ? "Times are suggestions. Approve each action to schedule it." :
            actions.length ? "These actions are already scheduled." :
            "No clear actions found. Start a line with a verb like “Send” or add a task manually in Todo.";
          $("plan-mode").scrollIntoView({ block: "start" });
          status.focus({ preventScroll: true });
        } catch (error) {
          if (session === token) status.textContent = message(error);
        } finally {
          if (session === token) live.disabled = local.disabled = false;
        }
      }
      live.onclick = () => review(true);
      local.onclick = () => review(false);
    } catch (error) {
      status.textContent = message(error);
      live.disabled = local.disabled = true;
    }
  };
}
