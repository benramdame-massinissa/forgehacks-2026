"""US-28 through Sophia's entry point. Fresh synthetic contexts, no model requests."""
import json
import os
from playwright.sync_api import expect, sync_playwright


def exercise(browser, width):
    p = browser.new_page(viewport=dict(width=width, height=812 if width == 375 else 930),
                         timezone_id="America/New_York", has_touch=width == 375)
    p.set_default_timeout(5000)
    p.clock.set_fixed_time("2028-02-28T12:00:00Z")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.resource_type in ("fetch", "xhr") else None)
    p.goto("http://127.0.0.1:8080/")
    todo = 'nav a[href="#/tasks"]'
    root = '[data-id="lecture"]'
    choose, fill = p.select_option, p.fill
    act = p.tap if width == 375 else p.click

    def raw(key="sophia.v1"):
        return p.evaluate("k => localStorage.getItem(k)", key)

    def state():
        return json.loads(raw())

    def seed(saved):
        p.evaluate("s => localStorage['sophia.v1'] = s", saved)

    def concurrent():
        data = state()
        data["tasks"][0]["action"] = "Updated elsewhere"
        seed(json.dumps(data))
        return raw()

    def shot(stage, target=None):
        if target:
            p.locator(target).evaluate("e => e.scrollIntoView({block:'center'})")
        assert p.evaluate("""[document.documentElement, ...document.querySelectorAll(
            'dialog[open], #todo, .family-controls, #daily-rows'
        )].every(e => e.scrollWidth <= e.clientWidth+1)"""), stage
        if folder := os.getenv("SUBTASK_SHOTS"):
            p.screenshot(path=f"{folder}/US28-{width}-{stage}.png")

    def progress(done):
        expect(p.locator(root + " .family-progress")).to_have_text(f"{done} of 2 subtasks done")
        tasks = state()["tasks"]
        children = [t for t in tasks if t.get("parentId") == "lecture"]
        assert len(children) == 2 and sum(t["done"] for t in children) == done
        assert not tasks[0]["done"]

    def upload(data):
        with p.expect_file_chooser() as picker:
            act("#backup-pick")
        picker.value.set_files(dict(name="synthetic.json", mimeType="application/json", buffer=data))

    old = state()
    old.pop("focus")
    seed(json.dumps(old))
    p.reload()
    act(todo)
    assert state() == old
    act(root + " .task-edit")
    fill("#task-title", "Design study")
    fill("#task-due", "2028-02-28")
    fill("#task-tags-input", "Design")
    act("#save-task")
    original = state()
    assert "focus" not in original

    for name in ["Collect references", "Draft slides"]:
        if width == 375:
            act(root + " .add-subtask")
        else:
            p.press(root + " .add-subtask", "Enter")
        expect(p.locator("#task-title")).to_be_focused()
        expect(p.locator("#task-choice")).to_be_disabled()
        expect(p.locator("#family-note")).to_contain_text("#Design")
        expect(p.locator("#repeat")).to_be_hidden()
        expect(p.locator("#task-due")).to_have_value("2028-02-28")
        fill("#task-title", name)
        if name == "Draft slides":
            fill("#task-due", "2028-02-29")
            choose("#task-priority", "high")
            expect(p.locator("#family-warning")).to_contain_text("after the parent deadline")
            shot("warning")
        act("#save-task")
    progress(0)
    first, second = [t["id"] for t in state()["tasks"][-2:]]
    a, b = [f'[data-id="{id}"]' for id in (first, second)]
    assert state()["blocks"] == original["blocks"]
    expect(p.locator(b + " .warning")).to_contain_text("after parent")
    expect(p.locator(a + " .add-subtask")).to_have_count(0)
    p.reload()
    act(root + " .family-links button")
    expect(p.locator(a + " .task-edit")).to_be_focused()
    act(a + " .task-edit")
    fill("#task-title", "Select references")
    fill("#task-length", "15")
    act("#save-task")
    act(root + " .task-edit")
    choose("#task-choice", "studio")
    fill("#task-tags-input", "Workshop")
    expect(p.locator("#family-warning")).to_contain_text("due after")
    act("#save-task")
    tag = state()["tags"][-1]["id"]
    for row, child in zip([a, b], state()["tasks"][-2:]):
        assert child["elementId"] == "studio" and "tagIds" not in child
        expect(p.locator(row)).to_contain_text("#Workshop")
        expect(p.locator(row)).to_contain_text("Personal project")
    expect(p.locator("#task-count")).to_have_text("4 tasks · 1h 45m")
    act(root + " input")
    expect(p.locator("#family-status")).to_contain_text("Finish all subtasks")
    progress(0)
    shot("family", root)

    saved = raw()
    act(a + " .task-edit")
    fill("#task-title", "Stale edit")
    other = concurrent()
    act("#save-task")
    expect(p.locator("#task-error")).to_contain_text("changed")
    assert raw() == other
    seed(saved)
    p.reload()
    act("#day-plan > summary")
    cards = p.locator("#daily-rows article")
    expect(cards).to_have_count(2)
    expect(cards.first).to_contain_text("Select references · Design study")
    start = cards.first.locator('[type="time"]')
    approve = cards.first.get_by_text("Approve", exact=True)
    start.fill("09:00")
    expect(approve).to_be_disabled()
    start.fill("11:00")
    expect(approve).to_be_enabled()
    other = concurrent()
    approve.click()
    expect(p.locator("#daily-status")).to_contain_text("changed")
    assert raw() == other
    seed(saved)
    act("#daily-refresh")
    shot("plan", "#daily-rows")
    approve.click()
    expect(cards).to_have_count(1)
    approve.click()
    expect(cards).to_have_count(0)
    act("#daily-refresh")
    expect(cards).to_have_count(0)
    act("#day-plan > summary")
    booked = state()
    assert booked["blocks"][:2] == original["blocks"]
    assert sorted(x["taskId"] for x in booked["blocks"]) == sorted(["lecture", "sport", first, second])
    act("#replan > summary")
    expect(p.locator("#replan-task option")).to_have_count(2)
    choose("#replan-task", first)
    fill("#replan-time", "09:05")
    expect(p.locator("#replan-confirm")).to_be_disabled()
    expect(p.locator("#replan-feedback")).to_contain_text("Design study")
    fill("#replan-time", "12:00")
    act("#replan-confirm")
    assert state()["blocks"] == [dict(x, start=720) if x["taskId"] == first else x for x in booked["blocks"]]
    act("#replan-undo")
    assert state() == booked
    act('nav a[href="#/calendar"]')
    expect(p.locator(f'#calendar [data-block-task="{first}"]')).to_have_count(1)
    act(f'#calendar [data-block-task="{first}"]')
    expect(p.locator("#family-note")).to_contain_text("Design study")
    act("#discard-task")
    act(todo)
    fill("#task-search", "Design study")
    choose("#task-element", "studio")
    choose("#task-filters-tag", tag)
    choose("#task-filters-priority", "high")
    choose("#task-filters-deadline", "2028-02-29")
    expect(p.locator("#task-count")).to_have_text("1 task · 30m")
    act('#task-status [value="done"]')
    expect(p.locator("#task-count")).to_have_text("0 tasks · 0m")
    act("#search-open")
    fill("#global-query", "Design study")
    for key, value in [("tag", tag), ("element", "studio"), ("deadline", "future"), ("priority", "high")]:
        choose("#global-filters-" + key, value)
    expect(p.locator("#global-status")).to_contain_text("2 matches")
    expect(p.locator("#result-0")).to_contain_text("Subtask of Design study")
    choose("#global-filters-status", "done")
    expect(p.locator("#global-status")).to_contain_text("0 results")
    choose("#global-filters-status", "open")
    shot("search")
    p.press("#global-query", "Enter")
    expect(p.locator(b + " .task-edit")).to_be_focused()
    assert state() == booked

    for outcome in ["deferred", "completed"]:
        act(a + " .start-task")
        expect(p.locator("#focus-title")).to_contain_text("Select references · Design study")
        p.reload()
        act(todo)
        active = raw()
        act(a + " input")
        assert raw() == active
        act("#back-focus")
        act(f'[data-outcome="{outcome}"]')
        act(todo)
        # Progress can match in the hidden Todo section before hashchange.
        # Wait for navigation to finish before sending Space to the next task.
        expect(p.locator("#tasks h1")).to_be_focused()
        progress(int(outcome == "completed"))
    assert [s["taskId"] for s in state()["focus"]["sessions"]] == [first, first]
    if width == 375:
        act(b + " input")
    else:
        p.press(b + " input", "Space")
    p.reload()
    progress(2)
    shot("ready", root)
    act(root + " input")
    assert state()["tasks"][0]["done"]
    act('#todo [data-group="Done"] summary')
    expect(p.locator(a + " input")).to_be_disabled()
    act(root + " input")
    progress(2)

    saved = raw()
    act("#backup-open")
    with p.expect_download() as download:
        act("#backup-download")
    file = download.value.path().read_bytes()
    assert json.loads(file)["data"] == state()
    act("#backup-cancel")
    messages = []
    p.once("dialog", lambda d: (messages.append(d.message), d.dismiss()))
    act(root + " .archive-family")
    assert raw() == saved and all(x in messages[0] for x in ["2 subtasks", "Calendar", "Focus"])
    for stale in [True, False]:
        p.once("dialog", lambda d: d.accept())
        act(root + " .archive-family")
        assert state()["tasks"][0]["familyArchived"]
        assert state()["blocks"] == booked["blocks"]
        assert state()["focus"] == json.loads(saved)["focus"]
        if stale:
            other = concurrent()
        act("#family-undo")
        if stale:
            expect(p.locator("#family-status")).to_contain_text("changed")
            assert raw() == other
            seed(saved)
            p.reload()
        else:
            assert raw() == saved
    p.once("dialog", lambda d: d.accept())
    act(root + " .archive-family")
    archived = raw()
    p.reload()
    act('#todo [data-group="Archived"] summary')
    shot("archive", root)
    expect(p.locator(root + " input")).to_be_disabled()
    act("#backup-open")
    invalid = json.loads(file)
    invalid["data"]["tasks"][-1]["parentId"] = "missing"
    upload(json.dumps(invalid).encode())
    expect(p.locator("#backup-error")).to_contain_text("parent")
    assert raw() == archived
    upload(file)
    expect(p.locator("#backup-rows")).to_contain_text("Subtasks included")
    expect(p.locator("#backup-rows")).to_contain_text("Archived families")
    act("#backup-confirm")
    assert raw() == saved
    act("#backup-cancel")
    act("#backup-open")
    act("#backup-rollback")
    act("#backup-confirm")
    assert raw() == archived
    act("#backup-cancel")
    act('#todo [data-group="Archived"] summary')
    act(root + " .archive-family")
    assert raw() == saved

    act(root + " .task-edit")
    choose("#repeat", "daily")
    p.check("#repeat-plan")
    act("#save-task")
    before = state()
    act(root + " .start-task")
    p.evaluate("() => { window.finishAgain = document.querySelector('[data-outcome=completed]').onclick; }")
    act('[data-outcome="completed"]')
    completed = state()
    p.evaluate("finishAgain()")
    assert state() == completed
    assert len(completed["tasks"]) == 5 and completed["tasks"][-1]["previousId"] == "lecture"
    assert completed["tasks"][-1]["deadline"] == "2028-02-29"
    assert completed["tasks"][2:4] == before["tasks"][2:4]
    assert len(completed["blocks"]) == 5
    act("#series-undo")
    assert state()["tasks"] == before["tasks"] and state()["blocks"] == before["blocks"]
    assert len(state()["focus"]["sessions"]) == 3
    act(todo)
    p.locator(root + " input").dblclick()
    assert len(state()["tasks"]) == 5 and len(state()["blocks"]) == 5
    personal = raw()
    p.once("dialog", lambda d: d.accept())
    with p.expect_navigation():
        act("#switch-workspace")
    act(todo)
    act('[data-id="cards"] .add-subtask')
    fill("#task-title", "Demo only")
    act("#save-task")
    assert json.loads(raw("sophia.demo.v1"))["tasks"][-1]["parentId"] == "cards"
    with p.expect_navigation():
        act("#switch-workspace")
    act(todo)
    assert raw() == personal
    expect(p.locator("#todo")).not_to_contain_text("Demo only")
    # An unbooked parent needs no placeholder Calendar time.
    before = state()
    act("#add-task")
    fill("#task-title", "Organize seminar")
    choose("#task-choice", "studio")
    fill("#task-due", "2028-03-01")
    p.uncheck("#plan-now")
    act("#save-task")
    parent_id = state()["tasks"][-1]["id"]
    act(f'[data-id="{parent_id}"] .add-subtask')
    fill("#task-title", "Send agenda")
    p.check("#plan-now")
    fill("#task-date", "2028-03-01")
    fill("#task-start", "10:00")
    act("#save-task")
    after = state()
    assert after["blocks"] == before["blocks"] + [
        dict(taskId=after["tasks"][-1]["id"], date="2028-03-01", start=600)]
    assert after["tasks"][-1]["parentId"] == parent_id
    act('nav a[href="#/para"]')
    act('#para button[value="studio"]')
    p.once("dialog", lambda d: d.dismiss())
    act("#archive-element")
    assert state() == after
    p.once("dialog", lambda d: d.accept())
    act("#archive-element")
    assert state()["tasks"] == after["tasks"] and state()["blocks"] == after["blocks"]
    act('#para button[value="studio"]')
    assert state()["focus"] == after["focus"]
    assert not errors, errors
    p.close()
    print(width, "subtasks, planning, search, Focus, history, recovery, recurrence and isolation passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 768, 375]:
        exercise(browser, width)
    browser.close()
