import { filterControls } from "./filters.js";
import { limit, searchIndex } from "./search.js";
import { key, readCurrent } from "./storage.js";

function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

export function searchPanel($, reveal, capture) {
  const dialog = $("search-dialog"), input = $("global-query");
  const list = $("global-results"), status = $("global-status");
  const filters = filterControls($("global-filters"), results, true);
  const more = $("global-more"), reset = $("global-reset");
  let saved, lookup, options, index;

  function select(next) {
    options[index]?.setAttribute("aria-selected", "false");
    index = next;
    const target = options[index];
    target.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", target.id);
    target.scrollIntoView({ block: "nearest" });
  }

  function clear(message) {
    more.hidden = true;
    options = [];
    index = -1;
    input.removeAttribute("aria-activedescendant");
    list.replaceChildren();
    status.textContent = message;
  }

  function discard(message = "") {
    saved = lookup = null;
    clear(message);
  }

  function stale() {
    discard("Workspace changed. Type again to refresh results.");
    input.focus();
  }

  function open(hit) {
    try {
      if (saved !== readCurrent()) return stale();
    } catch { return stale(); }
    if (["para", "notes"].includes(hit.type) && !$("editor").hidden) {
      status.textContent = "Finish your PARA edit before opening this result.";
      return;
    }
    dialog.close();
    reveal(hit, saved);
  }

  function results(event, showAll = false) {
    clear("");
    let result, active;
    try {
      const raw = readCurrent();
      if (saved !== raw) {
        const state = JSON.parse(raw);
        lookup = searchIndex(state);
        filters.refresh(state);
        saved = raw;
      }
      const selected = filters.read();
      active = !!input.value.trim() || !!Object.keys(selected).length;
      reset.hidden = !active;
      result = lookup(input.value, selected, showAll ? Infinity : limit);
    } catch {
      discard("Workspace unavailable. Check storage and reload.");
      return;
    }
    const { groups, empty } = result;
    if (empty) return clear("0 results · This workspace is empty. Add a PARA element to get started.");
    if (!active) return clear("Find a task, note, PARA element or Calendar block.");
    if (!groups.length) return clear("No matches · 0 results. Try changing your filters.");
    for (const { type, label, count, hits } of groups) {
      const group = document.createElement("div");
      group.setAttribute("role", "group");
      const heading = node("div", label + " · " + (count > hits.length ? hits.length + " of " : "") + count);
      heading.id = "results-" + type;
      group.setAttribute("aria-labelledby", heading.id);
      group.append(heading);
      for (const hit of hits) {
        const option = document.createElement("div");
        option.id = "result-" + options.length;
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        option.append(node("strong", hit.title), node("small", hit.meta));
        if (hit.snippet) option.append(node("span", hit.snippet));
        option.onclick = () => open(hit);
        group.append(option);
        options.push(option);
      }
      list.append(group);
    }
    const total = groups.reduce((sum, group) => sum + group.count, 0);
    more.hidden = options.length === total;
    status.textContent = total + (total === 1 ? " match" : " matches") +
      (more.hidden ? "" : " · Showing " + options.length);
    select(0);
    list.scrollTop = 0;
  }

  reset.onclick = () => {
    filters.reset();
    input.value = "";
    input.focus();
    results();
  };
  more.onclick = () => {
    input.focus();
    results(null, true);
  };
  input.oninput = results;
  input.onkeydown = event => {
    if (event.isComposing || !options.length) return;
    if (event.key === "Enter") {
      event.preventDefault();
      options[index].click();
    } else if (["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      select((index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
    }
  };
  $("search-close").onclick = () => dialog.close();
  dialog.onclose = () => {
    if (!dialog.open) {
      input.value = "";
      discard();
    }
  };
  window.addEventListener("hashchange", () => dialog.close());
  window.addEventListener("storage", event => {
    if (dialog.open && (event.key === key || event.key === null)) stale();
  });
  $("search-open").onclick = () => {
    $("search-workspace").textContent = $("workspace-name").textContent;
    if (document.activeElement === document.body) $("search-open").focus({ preventScroll: true });
    input.value = "";
    filters.reset();
    dialog.showModal();
    results();
  };
  $("quick-capture").onclick = capture;
  document.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.isComposing || event.repeat || event.shiftKey ||
        document.querySelector("dialog[open]") || !$("adjust-tip").hidden ||
        event.target.isContentEditable || event.target.closest("input, textarea, select")) return;
    const alt = event.altKey && !event.ctrlKey && !event.metaKey;
    const command = !event.altKey && (event.ctrlKey || event.metaKey);
    if ((alt || command) && event.code === "KeyK") {
      event.preventDefault();
      $("search-open").click();
    } else if (alt && event.code === "KeyC") {
      event.preventDefault();
      capture();
    }
  });
}
