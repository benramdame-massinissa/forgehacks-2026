"""Fresh workspaces, synthetic data and a controlled local clock on Sophia's entry point."""
import json
import os
from playwright.sync_api import expect, sync_playwright


def exercise(browser, width):
    p = browser.new_page(viewport=dict(width=width, height=812 if width == 375 else 930),
                         timezone_id="America/New_York", has_touch=width == 375)
    p.set_default_timeout(6000)
    p.clock.install(time="2028-02-28T14:59:00Z")
    p.clock.pause_at("2028-02-28T15:00:00Z")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.resource_type in ("fetch", "xhr") else None)
    p.goto("http://127.0.0.1:8080/")
    act = p.tap if width == 375 else lambda s: p.press(s, "Enter")
    home = 'nav a[href="#/home"]'
    first = "#milestone-list article:first-child "
    edit = first + "button[aria-haspopup]"
    toggle = first + ".guide-actions button:first-child"
    status = p.locator("#milestone-progress")
    undo = p.locator("#milestone-undo")
    weekly = p.locator("#weekly-milestones")
    dialog = p.locator("#milestone-dialog")
    personal, demo = "sophia.v1", "sophia.demo.v1"

    def raw(key=personal):
        return p.evaluate("k => localStorage.getItem(k)", key)

    def state():
        return json.loads(raw())

    def upload(data):
        with p.expect_file_chooser() as picker:
            act("#backup-pick")
        picker.value.set_files(dict(name="synthetic.json", mimeType="application/json", buffer=data))

    def shot(stage, target="#milestones"):
        assert p.evaluate("""document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('#milestones, #milestones button, #milestones summary, #weekly-milestones, #milestone-dialog, #milestone-form button')]
            .every(b => b.scrollWidth <= b.clientWidth + 1 &&
            (!b.matches('button,summary') || !b.offsetHeight || b.offsetHeight >= 44))"""), stage
        if folder := os.getenv("MILESTONE_SHOTS"):
            p.locator(target).screenshot(path=f"{folder}/US30-{width}-{stage}.png")

    expect(status).to_be_hidden()
    p.fill("#objective", "Publish a print portfolio")
    p.fill("#first-action", "Sketch the cover")
    act("#onboarding button:first-of-type")
    expect(status).to_have_text("No milestones yet")
    expect(p.locator("#cycle")).to_have_text("Week 1 of 12 · 84 days left")
    old = state()
    old.pop("focus")
    p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", old)
    p.reload()
    act("#milestones > summary")
    act("#milestone-add")
    expect(p.locator("#milestone-title")).to_be_focused()
    p.fill("#milestone-title", "Test")
    for date in ["2028-02-27", "2028-05-23"]:
        p.fill("#milestone-due", date)
        act("#milestone-save")
        expect(dialog).to_be_visible()
        assert state() == old
    p.fill("#milestone-due", "2028-05-22")
    p.fill("#milestone-title", "  ")
    act("#milestone-save")
    expect(p.locator("#milestone-error")).to_contain_text("title")
    p.fill("#milestone-title", "Release the collection")
    act("#milestone-save")
    expect(status).to_have_text("0 of 1 complete")
    assert "focus" not in state()
    act("#milestone-add")
    p.fill("#milestone-title", "  First proof  ")
    p.fill("#milestone-due", "2028-02-29")
    p.fill("#milestone-search", "no matches")
    expect(p.locator("#milestone-tasks small")).to_be_visible()
    expect(p.locator("#milestone-elements small")).to_be_visible()
    p.press("#milestone-search", "Enter")
    expect(dialog).to_be_visible()
    p.fill("#milestone-search", "design")
    expect(p.locator("#milestone-tasks small")).to_be_hidden()
    p.check('#milestone-tasks input[value="lecture"]')
    p.fill("#milestone-search", "classes")
    p.check('#milestone-elements input[value="study"]')
    p.fill("#milestone-search", "")
    expect(p.locator("#milestone-task-count")).to_contain_text("1 selected")
    expect(p.locator("#milestone-elements small")).to_be_hidden()
    shot("editor", "#milestone-dialog")
    act("#milestone-save")
    expect(p.locator(toggle)).to_be_focused()
    expect(p.locator(first + "h4")).to_have_text("First proof")
    expect(p.locator(first + "summary")).to_have_text("0 of 1 task done · 1 PARA element")
    expect(status).to_have_text("0 of 2 complete")
    assert "%" not in p.inner_text("#milestones")
    saved = raw()
    act(toggle)
    expect(status).to_have_text("1 of 2 complete")
    expect(undo).to_be_focused()
    assert state()["goal"]["milestones"][1]["completedOn"] == "2028-02-28"
    assert state()["tasks"] == old["tasks"]
    act("#milestone-undo")
    assert raw() == saved
    expect(undo).to_be_hidden()
    act(toggle)
    completed = raw()
    act(toggle)
    expect(undo).to_have_text("Undo reopening")
    act("#milestone-undo")
    assert raw() == completed
    p.reload()
    expect(undo).to_be_hidden()
    expect(status).to_have_text("1 of 2 complete")
    act("#milestones > summary")
    act(toggle)
    act(first + "summary")
    act(first + "details button:first-of-type")
    expect(p.locator('[data-id="lecture"] .task-edit')).to_be_focused()
    expect(p.locator('[data-id="lecture"] .milestone-tag')).to_contain_text("First proof")
    p.check('[data-id="lecture"] input')
    act(home)
    expect(p.locator("#home")).to_be_visible()
    expect(undo).to_be_hidden()
    expect(p.locator(first + "summary")).to_have_text("1 of 1 task done · 1 PARA element")
    expect(status).to_have_text("0 of 2 complete")
    act(first + "details button:last-of-type")
    expect(p.locator("#para section:focus")).to_contain_text("Milestone · First proof")
    act('#para button[value="study"]')
    act("#archive-element")
    act(home)
    expect(p.locator("#home")).to_be_visible()
    expect(p.locator(first + "summary")).to_contain_text("1 PARA element (1 archived)")
    act(first + "details button:last-of-type")
    act('#para button[value="study"]')
    act(home)
    expect(p.locator("#home")).to_be_visible()
    expect(p.locator(first + "summary")).to_have_text("1 of 1 task done · 1 PARA element")
    act(first + "details button:first-of-type")
    p.uncheck('[data-id="lecture"] input')
    act('[data-id="lecture"] .add-subtask')
    p.fill("#task-title", "Select paper")
    act("#save-task")
    p.once("dialog", lambda d: d.accept())
    act('[data-id="lecture"] .archive-family')
    act(home)
    expect(p.locator("#home")).to_be_visible()
    expect(p.locator(first + "summary")).to_contain_text("0 of 1 task done (1 archived)")
    act(first + "details button:first-of-type")
    restore = p.locator('[data-id="lecture"] .archive-family')
    expect(restore).to_be_visible()
    expect(restore).to_have_text("Restore family")
    act('[data-id="lecture"] .archive-family')
    expect(p.locator("#family-status")).to_contain_text("restored")
    act(home)
    expect(p.locator("#home")).to_be_visible()
    expect(p.locator(first + "summary")).to_have_text("0 of 1 task done · 1 PARA element")
    act(edit)
    p.fill("#milestone-title", "First printed proof")
    p.check('#milestone-tasks input[value="sport"]')
    act("#milestone-save")
    expect(p.locator(first + "summary")).to_have_text("0 of 2 tasks done · 1 PARA element")
    act("#edit-goal")
    p.fill("#revised", "Publish two prints")
    act("#revision button:first-of-type")
    act("#milestone-list article:last-child .guide-actions button:first-child")
    saved = raw()
    shot("links")
    act("#review-week")
    expect(weekly).to_contain_text("1 of 2 complete across the goal")
    expect(weekly).to_contain_text("First printed proof")
    expect(weekly).to_contain_text("Release the collection")
    expect(weekly.locator("button, input, a")).to_have_count(0)
    expect(weekly.locator("li")).to_have_count(2)
    shot("review", "#weekly-review")
    act('nav a[href="#/home"]')
    assert saved == raw()
    # Local Sunday to Monday boundary, followed by the spring clock change.
    for instant, expected in [
        ("2028-02-28T04:59:00Z", "Starts 2028-02-28"),
        ("2028-03-06T04:59:00Z", "Week 1 of 12 · 78 days left"),
        ("2028-03-06T05:00:00Z", "Week 2 of 12 · 77 days left"),
        ("2028-03-13T04:00:00Z", "Week 3 of 12 · 70 days left"),
        ("2028-05-22T03:59:00Z", "Week 12 of 12 · 1 day left"),
        ("2028-05-22T04:00:00Z", "Due today"),
        ("2028-05-23T04:00:00Z", "Cycle ended"),
    ]:
        p.clock.set_system_time(instant)
        p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(p.locator("#cycle")).to_have_text(expected)
        if expected.startswith("Week 2"):
            expect(weekly).to_contain_text("No milestones due or completed this week")
        assert saved == raw()
    expect(p.locator(first + ".milestone-date")).to_contain_text("Overdue")
    act("#backup-open")
    with p.expect_download() as download:
        act("#backup-download")
    file = download.value.path().read_bytes()
    assert json.loads(file)["data"] == state()
    bad = json.loads(file)
    bad["data"]["goal"]["milestones"][1]["taskIds"] = ["missing"]
    upload(json.dumps(bad).encode())
    expect(p.locator("#backup-error")).to_contain_text("milestone")
    assert raw() == saved
    legacy = dict(json.loads(file), data=old)
    upload(json.dumps(legacy).encode())
    expect(p.locator("#backup-rows")).to_contain_text("Milestones")
    act("#backup-confirm")
    act("#backup-cancel")
    expect(status).to_have_text("No milestones yet")
    expect(undo).to_be_hidden()
    assert state() == old
    act("#backup-open")
    act("#backup-rollback")
    act("#backup-confirm")
    act("#backup-cancel")
    assert raw() == saved
    expect(undo).to_be_hidden()
    act("#milestones > summary")
    act(edit)
    p.once("dialog", lambda d: d.dismiss())
    act("#milestone-delete")
    assert raw() == saved
    p.once("dialog", lambda d: d.accept())
    act("#milestone-delete")
    expect(status).to_have_text("1 of 1 complete")
    for key in ["tasks", "elements", "blocks"]:
        assert state()[key] == json.loads(saved)[key]
    p.reload()
    act("#backup-open")
    upload(file)
    expect(p.locator("#backup-review")).to_be_visible()
    act("#backup-confirm")
    act("#backup-cancel")
    assert raw() == saved
    act("#milestones > summary")
    act(edit)
    p.fill("#milestone-title", "Obsolete title")
    other = state()
    other["goal"]["objective"] = "New goal wording"
    p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", other)
    act("#milestone-save")
    expect(p.locator("#milestone-error")).to_contain_text("changed")
    assert state() == other
    p.keyboard.press("Escape")
    act(toggle)
    other = state()
    other["goal"]["objective"] = "Another change"
    p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", other)
    act("#milestone-undo")
    expect(p.locator("#milestone-status")).to_contain_text("changed")
    assert state() == other
    act(edit)
    p.fill("#milestone-title", "Preserve draft")
    p.evaluate("window.dispatchEvent(new StorageEvent('storage', {key:'sophia.v1'}))")
    expect(p.locator("#milestone-title")).to_have_value("Preserve draft")
    expect(p.locator("#milestone-save")).to_be_disabled()
    expect(p.locator("#milestone-delete")).to_be_disabled()
    act("#milestone-cancel")
    act(edit)
    expect(p.locator("#milestone-save")).to_be_enabled()
    act("#milestone-cancel")
    assert state() == other
    personal_copy = raw()
    p.once("dialog", lambda d: d.accept())
    with p.expect_navigation():
        act("#switch-workspace")
    expect(status).to_have_text("1 of 3 complete")
    act("#milestones > summary")
    act(toggle)
    expect(status).to_have_text("0 of 3 complete")
    assert raw() == personal_copy
    demo_copy = raw(demo)
    with p.expect_navigation():
        act("#switch-workspace")
    expect(status).to_have_text("2 of 2 complete")
    expect(undo).to_be_hidden()
    assert raw() == personal_copy and raw(demo) == demo_copy
    assert not errors, errors
    p.close()
    print(width, "milestones, local weeks, counts, links, archive, undo, weekly review, backup and isolation passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 768, 375]:
        exercise(browser, width)
    browser.close()
