"""Use only fresh synthetic workspaces and files generated in this test."""
import json
import os
from playwright.sync_api import expect, sync_playwright


def exercise(browser, width):
    p = browser.new_page(viewport=dict(width=width, height=812 if width == 375 else 900),
                         has_touch=True, timezone_id="America/New_York")
    p.clock.set_fixed_time("2028-02-28T12:00:00Z")
    p.set_default_timeout(6000)
    errors, requests = [], []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: requests.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    p.goto("http://127.0.0.1:8080/")
    personal, demo = "sophia.v1", "sophia.demo.v1"

    def raw(key=personal):
        return p.evaluate("k => localStorage.getItem(k)", key)

    def act(selector):
        if width == 375:
            p.tap(selector)
        else:
            p.press(selector, "Enter")

    def download(selector="#backup-download"):
        with p.expect_download() as save:
            act(selector)
        assert save.value.suggested_filename.endswith(".json")
        return save.value.path().read_bytes()

    def choose(content, error=None, name="sophia-demo-2028-02-28.json"):
        with p.expect_file_chooser() as picker:
            act("#backup-pick")
        picker.value.set_files(dict(name=name, mimeType="application/json", buffer=content))
        if error:
            expect(p.locator("#backup-error")).to_contain_text(error)
            expect(p.locator("#backup-confirm")).to_be_hidden()
        else:
            expect(p.locator("#backup-title")).to_be_focused()
            expect(p.locator("#backup-review")).to_be_visible()
            expect(p.locator("#backup-rows tr")).to_have_count(14)
            for label in ["Cycle vision", "Subtasks included", "Reminders"]:
                expect(p.locator("#backup-rows")).to_contain_text(label)
            expect(p.locator("#backup-rows")).to_contain_text("Milestones")

    def shot(stage):
        assert p.evaluate("""document.documentElement.scrollWidth <= innerWidth &&
            document.querySelector('#backup').scrollWidth <= document.querySelector('#backup').clientWidth &&
            [...document.querySelectorAll('#backup button')].every(b => !b.offsetHeight || b.offsetHeight >= 44)""")
        if os.getenv("BACKUP_SHOTS"):
            p.screenshot(path=f"docs/us-25/US25-{width}-{stage}.png")

    def switch():
        with p.expect_navigation():
            act("#switch-workspace")
        # A hash change can precede the actual reload. Wait for app.js to finish
        # initializing before measuring network traffic from the backup actions.
        p.wait_for_selector('nav a[href="#/home"][aria-current="page"]')
        p.wait_for_selector("#backup-open")

    original = raw()
    p.evaluate("localStorage.setItem('unrelated', 'synthetic-only')")
    switch()
    p.click('nav a[href="#/tasks"]')
    expect(p.locator("#tasks")).to_be_visible()
    p.keyboard.press("Alt+n")
    p.fill("#task-title", "Review weekly field recordings")
    p.fill("#task-start", "11:00")
    p.select_option("#repeat", "daily")
    p.check("#repeat-plan")
    p.click("#save-task")
    p.get_by_label("Complete Review weekly field recordings").first.click()
    sample = raw(demo)
    assert json.loads(sample)["tasks"][-1]["deadline"] == "2028-02-29"
    assert raw() == original
    requests.clear()
    act("#backup-open")
    expect(p.get_by_role("dialog", name="Export & import")).to_be_visible()
    expect(p.locator("#backup-target")).to_have_text("Demo workspace")
    p.keyboard.press("Alt+n")
    expect(p.locator("#task-dialog")).to_be_hidden()
    file = download()
    exported = json.loads(file)
    assert exported == dict(workspace="demo", data=json.loads(sample), version=1, schema="sophia.v1")
    choose(file)
    act("#backup-confirm")
    expect(p.locator("#backup-status")).to_contain_text("Already identical")
    assert raw(demo) == sample and raw() == original and not requests
    act("#backup-cancel")
    switch()
    requests.clear()
    p.evaluate("""() => {
        const save = Storage.prototype.setItem;
        window.writes = [];
        Storage.prototype.setItem = function(k, v) {
            if (window.full) throw new DOMException('Full', 'QuotaExceededError');
            writes.push(k);
            return save.call(this, k, v);
        };
    }""")
    act("#backup-open")
    expect(p.locator("#backup-target")).to_have_text("Personal workspace")
    shot("before")
    personal_file = download()
    assert json.loads(personal_file)["data"] == json.loads(original)
    choose(file)
    expect(p.locator("#backup-confirm")).to_have_text("Replace Personal")
    expect(p.locator("#backup-rows")).to_contain_text("Repeating tasks")
    shot("preview")
    p.keyboard.press("Tab")
    expect(p.locator("#backup-cancel")).to_be_focused()
    act("#backup-cancel")
    expect(p.locator("#backup-open")).to_be_focused()
    assert raw() == original and not p.evaluate("writes")
    act("#backup-open")
    choose(file)
    p.keyboard.press("Escape")
    assert raw() == original and not p.evaluate("writes")
    act("#backup-open")
    choose(b"{", "Invalid JSON")
    choose(b"\xff", "UTF-8")
    choose(json.dumps(dict(exported, version=2)).encode(), "version")
    data = exported["data"]
    choose(json.dumps(dict(exported, data=dict(data, tasks=data["tasks"] * 2))).encode(), "Duplicate")
    choose(json.dumps(dict(exported, data=dict(data, elements=[]))).encode(), "missing PARA")
    if width == 1280:
        choose(b"x" * (5 * 1024 * 1024 + 1), "too large")
    assert raw() == original and raw(demo) == sample and not p.evaluate("writes")
    p.evaluate("localStorage.setItem('sophia.v1', '{')")
    choose(file, "unreadable")
    assert raw() == "{" and p.evaluate("writes") == [personal]
    p.evaluate("s => {localStorage.setItem('sophia.v1', s); writes.length = 0}", original)
    choose(file)
    p.evaluate("window.full = true")
    act("#backup-confirm")
    expect(p.locator("#backup-error")).to_contain_text("storage")
    assert raw() == original and not p.evaluate("writes")
    p.evaluate("window.full = false")
    choose(file)
    changed = json.dumps(dict(json.loads(original), onboarding="dismissed"))
    p.evaluate("s => localStorage.setItem('sophia.v1', s)", changed)
    act("#backup-confirm")
    expect(p.locator("#backup-error")).to_contain_text("changed")
    assert raw() == changed and p.evaluate("writes") == [personal]
    p.evaluate("s => {localStorage.setItem('sophia.v1', s); writes.length = 0}", original)
    choose(file)
    act("#backup-confirm")
    expect(p.locator("#backup-title")).to_have_text("Import complete")
    assert raw() == sample and raw(demo) == sample and p.evaluate("writes") == [personal]
    shot("after")
    expect(p.locator("#backup-pick")).to_be_hidden()
    assert download("#backup-previous") == personal_file
    assert json.loads(download())["data"] == data
    act("#backup-rollback")
    expect(p.locator("#backup-confirm")).to_have_text("Restore Personal")
    p.evaluate("window.full = true")
    act("#backup-confirm")
    assert raw() == sample and download("#backup-previous") == personal_file
    p.evaluate("window.full = false")
    act("#backup-rollback")
    act("#backup-confirm")
    assert raw() == original and raw(demo) == sample and p.evaluate("writes") == [personal, personal]
    expect(p.locator("#backup-rollback")).to_be_hidden()
    choose(file)
    act("#backup-confirm")
    act("#backup-cancel")
    expect(p.locator("#goal-summary")).to_contain_text(data["goal"]["objective"])
    act("#backup-open")
    act("#backup-rollback")
    p.evaluate("s => localStorage.setItem('sophia.v1', s)", changed)
    act("#backup-confirm")
    expect(p.locator("#backup-error")).to_contain_text("changed")
    assert raw() == changed
    assert raw(demo) == sample
    assert not requests, requests
    p.reload()
    act("#backup-open")
    expect(p.locator("#backup-rollback")).to_be_hidden()
    act("#backup-cancel")
    p.once("dialog", lambda d: d.accept())
    switch()
    act("#backup-open")
    choose(personal_file, name="sophia-personal.json")
    expect(p.locator("#backup-confirm")).to_have_text("Replace Demo")
    act("#backup-confirm")
    assert raw(demo) == original and raw() == changed
    act("#backup-cancel")
    p.reload()
    assert raw(demo) == original and raw() == changed and raw("unrelated") == "synthetic-only"
    if width == 1280:
        # Even if the bytes return to their prior value, editing ends rollback.
        act("#backup-open")
        choose(file)
        act("#backup-confirm")
        act("#backup-cancel")
        p.click('nav a[href="#/tasks"]')
        p.fill("#task-search", "Solve two conditional probability cards")
        p.click('[data-id="cards"] input')
        p.click('[data-id="cards"] input')
        assert raw(demo) == sample
        act("#backup-open")
        act("#backup-rollback")
        expect(p.locator("#backup-error")).to_contain_text("expired")
        assert json.loads(download("#backup-previous"))["data"] == json.loads(original)
        assert raw(demo) == sample and raw() == changed
    assert not errors, errors
    p.close()
    print(width, "backup passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [768, 1280, 375]:
        exercise(browser, width)
    browser.close()
