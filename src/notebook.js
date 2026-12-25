import { tagIndex, tagNames } from "./tags.js";
import { showTags, tagEditor } from "./tag-panel.js";
import { filingPanel } from "./filing-panel.js";
import { planPanel } from "./plan-panel.js";
import { changeNote, notesFor, writable } from "./notes.js";
import { zoneElements, activeGroups } from "./domain.js";

function node(tag, text) {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

function date(note) {
  return new Date(note.updatedAt).toLocaleString("en", {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });
}

function highlight(tag, text, query) {
  const block = node(tag, text);
  const at = text.toLowerCase().indexOf(query);
  if (query && at >= 0) {
    block.replaceChildren(text.slice(0, at), node("mark", text.slice(at, at + query.length)),
      text.slice(at + query.length));
  }
  return block;
}

function count(notes) {
  return notes.length + (notes.length === 1 ? " note" : " notes");
}

// A deliberately small text grammar. User text never becomes markup.
function read(container, title, body) {
  container.replaceChildren(node("h3", title));
  let list;
  for (const line of body.split("\n")) {
    const bullet = line.startsWith("- ");
    if (bullet && !list) {
      list = node("ul", "");
      container.append(list);
    }
    if (!bullet) list = null;
    const block = node(bullet ? "li" : line.startsWith("# ") ? "h4" : "div", "");
    const text = line.replace(/^[-#] /, "");
    for (const part of text.split(/(\*\*[^*]+\*\*|==[^=]+==)/g)) {
      if (part.length > 4 && ((part.startsWith("**") && part.endsWith("**")) ||
          (part.startsWith("==") && part.endsWith("=="))))
        block.append(node(part.startsWith("*") ? "strong" : "mark", part.slice(2, -2)));
      else block.append(part);
    }
    if (!text) block.append(document.createElement("br"));
    (list || container).append(block);
  }
}

export function notebook($, current, persist) {
  const dialog = $("book"), title = $("note-title"), body = $("note-body");
  const status = $("note-status");
  const tags = tagEditor($("note-tags"), changed);
  let owner, selected, editing = false, preview = false;

  function entry(element, note, query = "", global = false) {
    const button = node("button", "");
    const at = Math.max(0, note.body.toLowerCase().indexOf(query) - 30);
    const snippet = note.body.slice(at, at + 140).replace(/^[-#] |\*\*|==/gm, "");
    button.className = "entry";
    button.append(node("small", (global ? element.name + " · " : "") + date(note)),
      highlight("strong", note.title, query), highlight("span", (at ? "…" : "") + snippet, query));
    button.onclick = () => open(element, note);
    if (!global && selected?.id === note.id) button.setAttribute("aria-current", "true");
    return button;
  }

  function search(query, links) {
    const results = $("note-results"), hits = new Set();
    results.replaceChildren();
    if (!query) return hits;
    const rows = [...activeGroups, "Archives"].flatMap(group => zoneElements(current(), group))
      .filter(e => !links || links.has(e.id))
      .flatMap(e => notesFor(current(), e, query).map(note => ({ e, note })))
      .sort((a, b) => b.note.updatedAt - a.note.updatedAt);
    if (rows.length) results.append(node("h2", count(rows)));
    for (const { e, note } of rows) {
      hits.add(e.id);
      results.append(entry(e, note, query, true));
    }
    return hits;
  }

  function link(element) {
    const notes = notesFor(current(), element);
    const button = node("button", count(notes) + (notes.length ? " · " + date(notes[0]) : "") + "  →");
    button.className = "open-book";
    button.dataset.owner = element.id;
    button.setAttribute("aria-label", "Notes for " + element.name + ", " + count(notes));
    button.onclick = () => open(element);
    return button;
  }

  function dirty() {
    return dialog.open && editing &&
      (title.value !== (selected?.title ?? "") || body.value !== (selected?.body ?? "") || tags.dirty());
  }
  function leave() {
    return !dirty() || confirm("Discard unsaved changes to this note?");
  }
  function close() {
    if (!leave()) return false;
    $("filing").close();
    $("note-plan").close();
    dialog.close();
    const target = Array.from($("para").querySelectorAll(".open-book"))
      .find(button => button.dataset.owner === owner.id);
    (target || $("find-element")).focus({ preventScroll: true });
    return true;
  }

  const filter = $("within-book");
  function list() {
    const query = filter.value.trim().toLowerCase();
    const notes = notesFor(current(), owner, query);
    $("note-count").textContent = count(notes);
    $("entries").replaceChildren(...notes.map(n => entry(owner, n, query)));
    if (query && !notes.length) $("entries").append("No notes found.");
  }
  filter.oninput = list;

  function show(page, message = "") {
    const notes = notesFor(current(), owner);
    const active = writable(owner);
    dialog.dataset.page = page ? "paper" : "index";
    dialog.classList.toggle("editing", editing);
    $("book-name").textContent = owner.name;
    $("book-group").textContent = owner.group + (active ? "" : " · Read only");
    filter.hidden = notes.length < 2;
    if (filter.hidden) filter.value = "";
    $("index").hidden = !notes.length;
    list();
    $("new-note").hidden = !active || editing;
    $("file-note").hidden = $("plan-note").hidden = $("erase").hidden = $("revise").hidden = editing || !active || !selected;
    $("save-note").hidden = !editing;
    $("back-index").textContent = editing ? "Cancel" : "← Notes";
    $("writing").hidden = !editing;
    showTags($("note-labels"), editing ? [] : tagNames(tagIndex(current()), selected));
    $("reading").hidden = editing && !preview;
    $("preview").textContent = preview ? "Write" : "Preview";
    body.hidden = preview;
    title.hidden = preview;
    for (const b of $("format").querySelectorAll("button:not(#preview)")) b.hidden = preview;
    $("note-info").textContent = editing ? (dirty() ? "Unsaved" : "Draft") :
      selected ? "Edited " + date(selected) : "";
    status.textContent = message;
    if (preview) read($("reading"), title.value, body.value);
    else if (selected) read($("reading"), selected.title, selected.body);
    else read($("reading"), "No notes yet", active ?
      "Start with a question, a useful reference or your next decision." : "This notebook is archived.");
    $("paper").scrollTop = 0;
  }

  function open(element, note) {
    if (!leave()) return;
    if (!dialog.open) filter.value = "";
    owner = element;
    selected = note || notesFor(current(), owner)[0];
    editing = preview = false;
    show(Boolean(note));
    if (!dialog.open) dialog.showModal();
    if (note) $("reading").focus();
    else if (!selected && writable(owner)) $("new-note").focus();
    else $("leave-book").focus();
  }

  function edit(note) {
    selected = note;
    editing = true;
    preview = false;
    tags.start(current(), note);
    title.value = note?.title ?? "";
    body.value = note?.body ?? "";
    show(true);
    (note ? body : title).focus();
  }

  function write(remove = false) {
    if (remove && (!selected || !confirm("Delete “" + selected.title + "”? This cannot be undone."))) return;
    try {
      const id = selected?.id ?? crypto.randomUUID();
      const draft = remove ? null : { title: title.value, body: body.value };
      persist(state => {
        const next = changeNote(state, owner.id, id, selected, draft);
        if (remove) return next;
        // Metadata alone must not create another approvable content revision.
        const sameText = selected && selected.title === draft.title && selected.body === draft.body;
        return tags.apply(sameText ? state : next, "notes", id);
      });
      filter.value = "";
      owner = current().elements.find(e => e.id === owner.id);
      const notes = notesFor(current(), owner);
      selected = remove ? notes[0] : notes.find(n => n.id === id);
      editing = preview = false;
      show(true, remove ? "Note deleted" : "Saved");
      $("reading").focus();
    } catch (error) {
      status.textContent = error.name === "Error" ? error.message : "Cannot save. Check browser storage.";
      status.scrollIntoView({ block: "nearest" });
    }
  }

  function changed() {
    status.textContent = "";
    $("note-info").textContent = dirty() ? "Unsaved" : "Draft";
  }
  title.oninput = body.oninput = changed;
  function format(marker, inline) {
    const start = body.selectionStart, end = body.selectionEnd;
    const from = inline || !start ? start : body.value.lastIndexOf("\n", start - 1) + 1;
    const text = body.value.slice(from, end);
    const replacement = inline ? marker + text + marker : marker + text.split("\n").join("\n" + marker);
    body.setRangeText(replacement, from, end, "end");
    if (inline) body.setSelectionRange(start + 2, end + 2);
    body.focus();
    changed();
  }
  const buttons = $("format").querySelectorAll("button");
  ["# ", "- ", "**", "=="].forEach((marker, i) => {
    buttons[i].onclick = () => format(marker, i >= 2);
  });
  $("preview").onclick = () => {
    preview = !preview;
    show(true);
    if (!preview) body.focus();
  };
  $("new-note").onclick = () => edit(null);
  const file = filingPanel($, current, persist, (target, id) => {
    filter.value = "";
    open(target, current().notes.find(n => n.id === id));
  });
  $("file-note").onclick = () => file(selected, owner);
  const plan = planPanel($, persist);
  $("plan-note").onclick = () => plan(selected);
  $("revise").onclick = () => edit(selected);
  $("erase").onclick = () => write(true);
  $("save-note").onclick = () => write();
  $("back-index").onclick = () => {
    const latest = current().elements.find(e => e.id === owner.id);
    if (!latest) return close();
    const saved = editing && notesFor(current(), latest).find(n => n.id === selected?.id);
    open(latest, saved);
  };
  $("leave-book").onclick = close;
  dialog.oncancel = event => {
    event.preventDefault();
    if (editing) $("back-index").click();
    else close();
  };
  dialog.onkeydown = event => {
    if (!editing || !(event.ctrlKey || event.metaKey)) return;
    if (event.key.toLowerCase() === "s") {
      event.preventDefault();
      write();
    } else if (event.target === body && event.key.toLowerCase() === "b") {
      event.preventDefault();
      format("**", true);
    }
  };
  window.addEventListener("beforeunload", event => {
    if (dirty()) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  function refresh() {
    if (!dialog.open) return;
    const latest = current().elements.find(e => e.id === owner.id);
    if (!latest || editing) {
      status.textContent = "Planner changed elsewhere. Save checks for conflicts.";
      return;
    }
    owner = latest;
    const notes = notesFor(current(), owner);
    selected = notes.find(n => n.id === selected?.id) || notes[0];
    show(dialog.dataset.page === "paper");
  }
  return { link, search, close, refresh, open };
}
