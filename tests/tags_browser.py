"""US-27 from the app entry point, isolated synthetic data only."""
import json
import os
from legacy_demo import seed_legacy_demo
from playwright.sync_api import expect, sync_playwright


def exercise(browser, width):
    p = browser.new_page(viewport=dict(width=width, height=812 if width == 375 else 900),
                         has_touch=True, timezone_id="America/New_York")
    p.clock.set_fixed_time("2028-02-28T12:00:00Z")
    p.set_default_timeout(6000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.resource_type in ("fetch", "xhr") else None)
    p.goto("http://127.0.0.1:8080/")
    press, choose = p.keyboard.press, p.select_option
    act = p.tap if width == 375 else p.click
    query = p.locator("#global-query")
    status = p.locator("#global-status")
    steps = '[data-id="steps"]'

    def raw(key="sophia.demo.v1"):
        return p.evaluate("key => localStorage.getItem(key)", key)

    def switch():
        with p.expect_navigation():
            act("#switch-workspace")
        p.wait_for_selector("#search-open")

    def shot(stage):
        assert p.evaluate("""[document.documentElement, ...document.querySelectorAll(
            'dialog[open], dialog[open] #global-results, #paper, .agenda'
        )].every(e => e.scrollWidth <= e.clientWidth+1)""")
        if folder := os.getenv("TAG_SHOTS"):
            p.screenshot(path=f"{folder}/US27-{width}-{stage}.png")

    def search():
        act("#search-open")
        expect(query).to_be_focused()

    def find_note():
        search()
        query.fill("pilot walk")
        press("Enter")
        expect(p.locator("#reading")).to_be_focused()

    def manage():
        act("#manage-tags")
        choose("#tag-choice", tag)

    def upload(data):
        with p.expect_file_chooser() as picker:
            act("#backup-pick")
        picker.value.set_files(dict(name="synthetic.json", mimeType="application/json", buffer=data))

    personal = raw("sophia.v1")
    seed_legacy_demo(p)
    switch()
    demo = raw()
    act('nav a[href="#/tasks"]')
    act(steps + " .task-edit")
    p.fill("#task-tags-input", "  Sound    walk ")
    press("Enter")
    p.fill("#task-tags-input", "SOUND walk")
    act("#task-tags .tag-input button")
    expect(p.locator("#task-tags [role=status]")).to_contain_text("already")
    expect(p.locator("#task-tags .tag-list button")).to_have_count(2)
    assert raw() == demo
    choose("#repeat", "daily")
    act("#save-task")
    task_only = json.loads(raw())
    tag = task_only["tags"][-1]["id"]
    assert task_only["tags"][-1]["name"] == "Sound walk"
    assert task_only["tasks"][1]["tagIds"] == ["fieldwork", tag]
    act(steps + " input")
    assert json.loads(raw())["tasks"][-1]["tagIds"] == ["fieldwork", tag]
    act("#series-undo")
    assert json.loads(raw()) == task_only
    find_note()
    act("#revise")
    p.fill("#note-tags-input", "sound WALK")
    act("#note-tags .tag-input button")
    shot("note")
    act("#save-note")
    expect(p.locator("#note-labels")).to_have_text("#Sound walk")
    act("#leave-book")
    tagged = json.loads(raw())
    assert tagged["notes"][0] == dict(task_only["notes"][0], tagIds=[tag])
    assert tagged["tags"] == task_only["tags"]
    act('nav a[href="#/tasks"]')
    manage()
    p.fill("#tag-name", "  MIXING  ")
    act("#tag-rename")
    expect(p.locator("#tag-message")).to_contain_text("already")
    assert json.loads(raw()) == tagged
    p.fill("#tag-name", "Audio   tour")
    p.press("#tag-name", "Enter")
    expect(p.locator("#tag-message")).to_contain_text("renamed")
    press("Escape")
    saved = raw()
    assert json.loads(saved)["tasks"] == tagged["tasks"]
    p.reload()
    expect(p.locator(steps)).to_contain_text("#Audio tour")
    p.evaluate("""() => {
        window.writes = [];
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(k, v) { writes.push(k); save.call(this, k, v); };
    }""")
    choose("#task-filters-tag", tag)
    choose("#task-filters-deadline", "2028-02-29")
    choose("#task-filters-priority", "high")
    choose("#task-element", "atlas")
    act('#task-status [value="open"]')
    expect(p.locator("#task-count")).to_have_text("1 task · 45m")
    expect(p.locator("#todo .row")).to_have_count(1)
    p.locator(".agenda").evaluate("e => e.scrollIntoView({block:'center'})")
    shot("todo")
    act('#task-status [value="done"]')
    expect(p.locator("#task-count")).to_have_text("0 tasks · 0m")
    expect(p.locator("#todo .row")).to_have_count(0)
    search()
    choose("#global-filters-tag", tag)
    expect(status).to_contain_text("3 matches")
    expect(p.locator("#global-results [role=group]")).to_have_count(3)
    choose("#global-filters-priority", "high")
    choose("#global-filters-deadline", "future")
    choose("#global-filters-element", "atlas")
    choose("#global-filters-status", "open")
    query.fill("steps")
    expect(status).to_contain_text("2 matches")
    shot("search")
    choose("#global-filters-status", "done")
    expect(status).to_contain_text("0 results")
    expect(p.locator("#global-results [role=option]")).to_have_count(0)
    act("#global-reset")
    expect(query).to_be_focused()
    expect(p.locator("#global-filters .filtered")).to_have_count(0)
    choose("#global-filters-status", "open")
    expect(status).to_contain_text("12 matches")
    act("#global-more")
    expect(p.locator("#global-results [role=option]")).to_have_count(12)
    choose("#global-filters-tag", tag)
    query.focus()
    press("ArrowDown")
    press("Enter")
    expect(p.locator('#calendar [data-block-task="steps"]')).to_be_focused()
    search()
    choose("#global-filters-tag", tag)
    act("#result-0")
    expect(p.locator(steps + " .task-edit")).to_be_focused()
    expect(p.locator("#reset-tasks")).to_be_hidden()
    assert not p.evaluate("writes") and raw() == saved

    # Simulate another tab's edit before the storage event reaches this one.
    def concurrent():
        p.evaluate("""() => {
            const state = JSON.parse(localStorage['sophia.demo.v1']);
            state.tags.at(-1).name = 'Another edit';
            localStorage['sophia.demo.v1'] = JSON.stringify(state);
        }""")
        return raw()

    def restore():
        p.evaluate("s => localStorage['sophia.demo.v1'] = s", saved)
        p.reload()

    search()
    choose("#global-filters-tag", tag)
    other = concurrent()
    act("#result-0")
    expect(status).to_contain_text("changed")
    assert raw() == other
    restore()
    manage()
    other = concurrent()
    p.once("dialog", lambda d: d.accept())
    act("#tag-delete")
    expect(p.locator("#tag-message")).to_contain_text("changed")
    assert raw() == other
    restore()
    find_note()
    act("#revise")
    p.fill("#note-tags-input", "new tag")
    other = concurrent()
    act("#save-note")
    expect(p.locator("#note-status")).to_contain_text("changed")
    assert raw() == other
    press("Escape")
    restore()
    act('nav a[href="#/tasks"]')
    act(steps + " input")
    other = concurrent()
    act("#series-undo")
    expect(p.locator("#series-message")).to_contain_text("changed")
    assert raw() == other
    restore()

    act("#backup-open")
    with p.expect_download() as download:
        act("#backup-download")
    file = download.value.path().read_bytes()
    assert json.loads(file)["data"] == json.loads(saved)
    act("#backup-cancel")
    manage()
    p.once("dialog", lambda d: d.dismiss())
    act("#tag-delete")
    assert raw() == saved
    p.once("dialog", lambda d: d.accept())
    act("#tag-delete")
    act("#tag-close")
    deleted = raw()
    expected = task_only["tasks"]
    expected[1]["tagIds"] = ["fieldwork"]
    assert json.loads(deleted)["tasks"] == expected
    assert json.loads(deleted)["notes"][0] == dict(tagged["notes"][0], tagIds=[])
    assert json.loads(deleted)["elements"] == tagged["elements"]
    act("#backup-open")
    invalid = json.loads(file)
    invalid["data"]["tags"].pop()
    upload(json.dumps(invalid).encode())
    expect(p.locator("#backup-error")).to_contain_text("tag link")
    assert raw() == deleted
    upload(file)
    expect(p.locator("#backup-rows")).to_contain_text("Tags")
    act("#backup-confirm")
    assert raw() == saved
    act("#backup-cancel")
    choose("#task-filters-tag", tag)
    act("#backup-open")
    act("#backup-rollback")
    act("#backup-confirm")
    assert raw() == deleted
    act("#backup-cancel")
    expect(p.locator("#task-filters-tag")).to_have_value("")
    switch()
    assert raw("sophia.v1") == personal
    search()
    expect(p.locator("#global-filters-tag option")).to_have_count(1)
    query.fill("Fieldwork")
    expect(status).to_contain_text("No matches")
    press("Escape")
    act('nav a[href="#/tasks"]')
    act("#add-task")
    p.fill("#task-tags-input", "Discard this label")
    press("Enter")
    act("#discard-task")
    assert raw("sophia.v1") == personal
    act("#add-task")
    p.fill("#task-title", "Read the brief")
    choose("#task-choice", "studio")
    p.fill("#task-tags-input", "Personal only")
    act("#save-task")
    label = json.loads(raw("sophia.v1"))["tags"][0]
    assert label["name"] == "Personal only"
    act('nav a[href="#/para"]')
    act('.open-book[data-owner="studio"]')
    act("#new-note")
    p.fill("#note-title", "Project brief")
    p.fill("#note-body", "Review the outline with the team.")
    p.fill("#note-tags-input", "PERSONAL only")
    press("Enter")
    p.fill("#note-tags-input", "<img src=x>")
    press("Enter")
    act("#save-note")
    expect(p.locator("#note-labels img")).to_have_count(0)
    expect(p.locator("#note-labels")).to_contain_text("<img src=x>")
    act("#leave-book")
    before = json.loads(raw("sophia.v1"))
    act('#para button[value="studio"]')
    act("#archive-element")
    search()
    choose("#global-filters-tag", label["id"])
    expect(status).to_contain_text("3 matches")
    expect(p.locator("#global-results small")).to_contain_text(["Archived"] * 3)
    act("#result-1")
    expect(p.locator("#revise")).to_be_hidden()
    act("#leave-book")
    act('#para button[value="studio"]')
    restored = json.loads(raw("sophia.v1"))
    for key in ["tags", "tasks", "notes", "blocks", "focus"]:
        assert restored[key] == before[key]
    assert raw() == deleted
    assert not errors, errors
    p.close()
    print(width, "tags, combined filters, stale edits, recurrence, backups and isolation passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 768, 375]:
        exercise(browser, width)
    browser.close()
