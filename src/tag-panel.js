import { taskTree } from "./subtasks.js";
import { assignTags, changeTag, fold, tagIndex, tagName, tagNames } from "./tags.js";

function node(type, text = "") {
  const item = document.createElement(type);
  item.textContent = text;
  return item;
}

export function showTags(container, names) {
  container.replaceChildren(...names.map(name => node("span", "#" + name)));
}

// One local draft per item editor. Neither typing nor adding chips writes storage.
export function tagEditor(container, changed) {
  const list = node("div"), line = node("div"), input = node("input");
  const label = node("label", "Tags"), add = node("button", "Add");
  const choices = node("datalist"), message = node("div");
  let catalog, original, selected;
  list.className = "tag-list";
  line.className = "tag-input";
  input.id = container.id + "-input";
  label.htmlFor = input.id;
  input.placeholder = "Choose or create a tag";
  input.autocomplete = "off";
  choices.id = container.id + "-choices";
  input.setAttribute("list", choices.id);
  add.type = "button";
  message.setAttribute("role", "status");
  line.append(input, add);
  container.append(label, line, choices, list, message);

  function draw() {
    list.replaceChildren(...selected.map(name => {
      const button = node("button", "#" + name + " ×");
      button.type = "button";
      button.setAttribute("aria-label", "Remove tag " + name);
      button.onclick = () => {
        selected = selected.filter(n => n !== name);
        draw();
        message.textContent = name + " removed from draft.";
        input.focus();
        changed();
      };
      return button;
    }));
  }

  function include() {
    const name = tagName(input.value);
    const key = fold(name);
    if (selected.some(n => fold(n) === key)) message.textContent = "Tag already added.";
    else {
      selected.push(catalog.find(tag => fold(tag.name) === key)?.name ?? name);
      draw();
      message.textContent = "";
    }
    input.value = "";
    changed();
  }
  add.onclick = () => {
    try { include(); }
    catch (error) { message.textContent = error.message; }
    input.focus();
  };
  input.oninput = () => {
    message.textContent = "";
    changed();
  };
  input.onkeydown = event => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      add.click();
    }
  };

  function dirty() {
    return !!input.value.trim() || JSON.stringify(selected) !== JSON.stringify(original);
  }
  return {
    dirty,
    start(state, item) {
      catalog = state.tags ?? [];
      original = tagNames(tagIndex(state), item);
      selected = [...original];
      input.value = message.textContent = "";
      choices.replaceChildren(...catalog.map(tag => new Option(tag.name, tag.name)));
      draw();
    },
    apply(state, type, id) {
      if (JSON.stringify(state.tags ?? []) !== JSON.stringify(catalog))
        throw Error("Tags changed. Reopen this item before saving.");
      if (input.value.trim()) include();
      return dirty() ? assignTags(state, type, id, selected) : state;
    },
  };
}

export function tagManager($, read, commit, deleted) {
  const dialog = $("tag-dialog"), choice = $("tag-choice"), name = $("tag-name");
  const status = $("tag-message"), usage = $("tag-usage");
  let snapshot;

  function select() {
    const id = choice.value;
    name.value = snapshot.tags?.find(t => t.id === id)?.name ?? "";
    for (const control of [name, choice, $("tag-delete"), $("tag-rename")]) control.disabled = !id;
    const count = rows => (rows ?? []).filter(row => row.tagIds?.includes(id)).length;
    usage.textContent = id ? count(snapshot.tasks.map(taskTree(snapshot).root)) + " tasks · " + count(snapshot.notes) +
      " notes · Includes archived items" : "Add a tag while editing a task or note.";
    status.textContent = "";
  }
  function refresh(id) {
    snapshot = read();
    choice.replaceChildren(...(snapshot.tags ?? []).map(t => new Option("#" + t.name, t.id)));
    if (id) choice.value = id;
    select();
  }
  function save(remove) {
    const id = choice.value;
    const current = snapshot.tags.find(t => t.id === id);
    if (remove && !confirm("Delete “" + current.name + "” across this workspace, including archives? " +
        "All tasks, notes and PARA links will stay.")) return;
    if (commit(() => changeTag(read(), id, remove ? null : name.value),
      null, status, JSON.stringify(snapshot))) {
      if (remove) deleted(id);
      refresh(remove ? null : id);
      status.textContent = remove ? "Tag deleted. All items kept." : "Tag renamed.";
      (choice.disabled ? $("tag-close") : choice).focus();
    }
  }
  $("manage-tags").onclick = () => {
    $("tag-workspace").textContent = $("workspace-name").textContent;
    refresh();
    dialog.showModal();
    if (!choice.disabled) choice.focus();
  };
  choice.onchange = select;
  $("tag-form").onsubmit = event => {
    event.preventDefault();
    save(false);
  };
  $("tag-delete").onclick = () => save(true);
  $("tag-close").onclick = () => dialog.close();
  window.addEventListener("hashchange", () => dialog.close());
}
