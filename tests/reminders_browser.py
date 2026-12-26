"""Fresh Chromium contexts only. All notification API calls go to a local spy."""
import json
import os
from playwright.sync_api import expect, sync_playwright


def page(browser, width=1280, permission="default", answer="granted", failure=""):
    p = browser.new_context(viewport=dict(width=width, height=812 if width == 375 else 930),
                         timezone_id="America/New_York", has_touch=width == 375).new_page()
    p.set_default_timeout(5000)
    p.clock.install(time="2028-02-28T11:59:00Z")
    p.clock.pause_at("2028-02-28T12:00:00Z")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.resource_type in ("fetch", "xhr") else None)
    p.add_init_script("""(() => {
        const [permission, answer, failure] = %s;
        window.requests = 0;
        window.shown = [];
        window.Notification = permission === "missing" ? undefined : class {
            static permission = permission;
            static async requestPermission() {
                requests++;
                if (failure === "request") throw Error("unavailable");
                return this.permission = answer;
            }
            constructor(title, options) {
                if (failure === "constructor") throw Error("unsupported");
                shown.push([title, options]);
                if (failure === "async") queueMicrotask(() => this.onerror());
            }
        };
    })()""" % json.dumps([permission, answer, failure]))
    p.goto("http://127.0.0.1:8080/")
    assert p.evaluate("[requests, shown.length]") == [0, 0]
    return p, errors


def exercise(browser, width):
    p, errors = page(browser, width)
    act = p.tap if width == 375 else lambda selector: p.press(selector, "Enter")
    dialog = p.locator("#reminder-dialog")
    rows = p.locator("#reminder-rows")
    todo = 'nav a[href="#/tasks"]'
    root = '[data-id="lecture"]'
    ack = '[data-action$=".ack"]'
    snooze = '[data-action$=".snooze"]'
    edit = '[data-action$=".edit"]'
    delete = '[data-action$=".delete"]'

    def raw(key="sophia.v1"):
        return p.evaluate("k => localStorage.getItem(k)", key)

    def state():
        return json.loads(raw())

    def wake():
        p.evaluate("""() => {
            window.dispatchEvent(new Event('focus'));
            document.dispatchEvent(new Event('visibilitychange'));
        }""")

    def shot(stage):
        assert p.evaluate("""document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('#reminder-dialog, #reminder-dialog button, #reminder-form')]
            .every(b => b.scrollWidth <= b.clientWidth + 1 &&
            (!b.matches('button') || !b.offsetHeight || b.offsetHeight >= 44))"""), stage
        if folder := os.getenv("REMINDER_SHOTS"):
            p.screenshot(path=f"{folder}/US29-{width}-{stage}.png")

    def upload(data):
        with p.expect_file_chooser() as picker:
            act("#backup-pick")
        picker.value.set_files(dict(name="synthetic.json", mimeType="application/json", buffer=data))

    old = state()
    old.pop("focus")
    p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", old)
    p.reload()
    act("#reminder-open")
    expect(dialog).to_contain_text("America/New_York")
    assert old == state() and p.evaluate("requests") == 0
    act("#reminder-add")
    expect(p.locator("#reminder-task")).to_be_focused()
    p.fill("#reminder-at", "2028-03-12T02:30")
    expect(p.locator("#reminder-save")).to_be_disabled()
    p.fill("#reminder-at", "2028-02-28T07:01")
    shot("fixed")
    act("#reminder-save")
    expect(rows).to_contain_text("Upcoming")
    assert "focus" not in state()
    assert p.evaluate("requests") == 0
    act("#alert-toggle")
    assert p.evaluate("requests") == 1
    expect(p.locator("#alert-status")).to_contain_text("Alerts on")
    p.clock.fast_forward(60000)
    expect(rows).to_contain_text("Due now")
    p.wait_for_function("shown.length === 1")
    assert "design" not in p.evaluate("JSON.stringify(shown)").lower()
    wake()
    shot("due")
    saved = raw()
    p.reload()
    act("#reminder-open")
    act("#alert-toggle")
    wake()
    act(edit)
    act("#reminder-save")
    assert raw() == saved
    # Wait until earlier Web Lock callbacks have finished, without a sleep.
    p.evaluate("navigator.locks.request('sophia.v1.alert.', () => {})")
    assert p.evaluate("[requests, shown.length]") == [1, 0]
    p.evaluate("s => window.again = document.querySelector(s).onclick", snooze)
    act(snooze)
    saved = raw()
    p.evaluate("again()")
    assert raw() == saved
    expect(rows).to_contain_text("Snoozed")
    expect(rows).to_contain_text("07:11")
    p.clock.set_system_time("2028-02-28T12:12:00Z")
    wake()
    expect(rows).to_contain_text("Overdue")
    p.wait_for_function("shown.length === 1")
    p.evaluate("s => window.again = document.querySelector(s).onclick", ack)
    act(ack)
    saved = raw()
    p.evaluate("again()")
    assert raw() == saved and not state()["tasks"][0]["done"]
    p.reload()
    act("#reminder-open")
    expect(rows).to_contain_text("Acknowledged")
    act(edit)
    p.select_option("#reminder-mode", "start")
    p.fill("#reminder-offset", "15")
    act("#reminder-save")
    expect(rows).to_contain_text("08:45")
    act(edit)
    p.fill("#reminder-offset", "30")
    other = state()
    other["tasks"][0]["action"] = "Design workshop"
    p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", other)
    act("#reminder-save")
    expect(p.locator("#reminder-status")).to_contain_text("changed")
    assert state() == other
    p.keyboard.press("Escape")
    expect(p.locator("#reminder-open")).to_be_focused()
    p.reload()
    act(todo)
    expect(p.locator(todo)).to_have_attribute("aria-current", "page")
    act(root + " .task-edit")
    p.fill("#task-due", "2028-02-29")
    p.select_option("#repeat", "daily")
    p.check("#repeat-plan")
    act("#save-task")
    act("#replan > summary")
    p.select_option("#replan-task", "lecture")
    p.fill("#replan-time", "12:00")
    act("#replan-confirm")
    act("#reminder-open")
    expect(rows).to_contain_text("11:45")
    act(edit)
    p.select_option("#reminder-mode", "deadline")
    shot("relative")
    act("#reminder-save")
    expect(rows).to_contain_text("29 Feb 2028, 08:45")
    act("#reminder-add")
    p.fill("#reminder-at", "2028-02-27T23:59")
    expect(p.locator("#reminder-preview")).to_contain_text("Already due")
    act("#reminder-save")
    shot("combined")
    act("#reminder-close")
    saved = raw()
    act("#backup-open")
    with p.expect_download() as download:
        act("#backup-download")
    file = download.value.path().read_bytes()
    assert json.loads(file)["data"] == state()
    act("#backup-cancel")
    act("#reminder-open")
    act(delete)
    act("#reminder-close")
    previous = raw()
    assert len(state()["reminders"]) == 1
    act("#backup-open")
    invalid = json.loads(file)
    invalid["data"]["reminders"][0]["taskId"] = "absent"
    upload(json.dumps(invalid).encode())
    expect(p.locator("#backup-error")).to_contain_text("reminder")
    assert raw() == previous
    upload(file)
    expect(p.locator("#backup-rows")).to_contain_text("Reminders")
    act("#backup-confirm")
    assert raw() == saved
    act("#backup-cancel")
    act("#reminder-open")
    expect(rows.locator("article")).to_have_count(2)
    act("#reminder-close")
    act("#backup-open")
    act("#backup-rollback")
    act("#backup-confirm")
    assert raw() == previous
    act("#backup-cancel")
    act(root + " .start-task")
    act('[data-outcome="completed"]')
    assert state()["reminders"] == [] and state()["tasks"][-1]["previousId"] == "lecture"
    assert len(state()["blocks"]) == 3 and len(state()["focus"]["sessions"]) == 1
    act("#series-undo")
    assert state()["reminders"] == []
    act(todo)
    expect(p.locator(todo)).to_have_attribute("aria-current", "page")
    act(root + " .add-subtask")
    p.fill("#task-title", "Sketch layout")
    act("#save-task")
    act("#reminder-open")
    act("#reminder-add")
    p.select_option("#reminder-task", state()["tasks"][-1]["id"])
    act("#reminder-save")
    act("#reminder-close")
    p.once("dialog", lambda d: d.accept())
    act(root + " .archive-family")
    assert state()["reminders"] == []
    act("#reminder-open")
    act("#reminder-add")
    p.fill("#reminder-at", "2028-02-27T18:00")
    act("#reminder-save")
    act("#reminder-close")
    personal = raw()
    p.once("dialog", lambda d: d.accept())
    with p.expect_navigation():
        act("#switch-workspace")
    # The route change can finish before the new document binds its controls.
    expect(p.locator("#workspace-name")).to_have_text("Demo workspace")
    expect(p.locator('nav a[href="#/home"]')).to_have_attribute("aria-current", "page")
    act("#reminder-open")
    expect(rows).to_contain_text("Upcoming · 2")
    seeded = json.loads(raw("sophia.demo.v1"))["reminders"]
    act("#reminder-add")
    p.fill("#reminder-at", "2028-02-27T12:00")
    act("#reminder-save")
    act("#alert-toggle")
    p.wait_for_function("shown.length === 1")
    saved = json.loads(raw("sophia.demo.v1"))["reminders"]
    assert raw() == personal and len(saved) == 3 and saved[:-1] == seeded
    act("#reminder-close")
    with p.expect_navigation():
        act("#switch-workspace")
    expect(p.locator("#workspace-name")).to_have_text("Personal workspace")
    expect(p.locator("#reminder-open")).to_have_attribute("aria-label", "Reminders · 1 due")
    act("#reminder-open")
    expect(rows).to_contain_text("volleyball")
    assert raw() == personal and p.evaluate("[requests,shown.length]") == [0, 0]
    assert not errors, errors
    p.context.close()
    print(width, "reminder timing, actions, stale edits, replan, backup, Focus, archive and isolation passed")


def permissions(browser):
    for initial, result, failure, expected in [
        ("missing", "", "", "unavailable"), ("denied", "", "", "denied"),
        ("default", "denied", "", "denied"), ("default", "default", "", "not granted"),
        ("default", "", "request", "Cannot enable"),
        ("granted", "", "constructor", "failed"), ("granted", "", "async", "failed"),
        ("granted", "", "", "Alerts on"),
    ]:
        p, errors = page(browser, permission=initial, answer=result, failure=failure)
        p.click("#reminder-open")
        p.click("#reminder-add")
        p.fill("#reminder-at", "2028-02-27T23:00")
        p.click("#reminder-save")
        assert p.evaluate("[requests,shown.length]") == [0, 0]
        if initial in ["missing", "denied"]:
            expect(p.locator("#alert-toggle")).to_be_disabled()
        else:
            p.click("#alert-toggle")
        expect(p.locator("#alert-status")).to_contain_text(expected)
        expect(p.locator("#reminder-rows")).to_contain_text("Overdue")
        if expected == "Alerts on":
            p.wait_for_function("shown.length === 1")
            p.evaluate("Notification.permission = 'denied'; window.dispatchEvent(new Event('focus'))")
            expect(p.locator("#alert-status")).to_contain_text("denied")
        assert p.evaluate("requests") == int(initial == "default")
        assert p.evaluate("shown.length") == int(failure == "async" or expected == "Alerts on")
        assert not errors, errors
        p.context.close()
    print("8 simulated permission, revocation and failure cases passed")


def competing_tabs(browser):
    first, errors = page(browser, permission="granted")
    first.click("#reminder-open")
    first.click("#reminder-add")
    first.fill("#reminder-at", "2028-02-27T23:00")
    first.click("#reminder-save")
    second = first.context.new_page()
    second.set_default_timeout(5000)
    second.on("pageerror", lambda e: errors.append(str(e)))
    second.add_init_script("""window.shown = [];
        window.Notification = class {
            static permission = 'granted';
            constructor(title) { shown.push(title); }
        };""")
    second.goto("http://127.0.0.1:8080/")
    second.click("#reminder-open")
    # Hold the shared lock until both pages have queued an attempt.
    first.evaluate("""() => new Promise(ready => {
        navigator.locks.request('sophia.v1.alert.', () => new Promise(done => {
            window.release = done;
            ready();
        }));
    })""")
    for p in (first, second):
        p.click("#alert-toggle")
    assert first.evaluate("(async () => (await navigator.locks.query()).pending.length)()") == 2
    first.evaluate("release(); navigator.locks.request('sophia.v1.alert.', () => {})")
    assert sum(p.evaluate("shown.length") for p in (first, second)) == 1
    # Another page changes the record while the original editor is open.
    second.click('[data-action$=".edit"]')
    first.click('[data-action$=".ack"]')
    second.fill("#reminder-at", "2028-02-29T19:00")
    second.click("#reminder-save")
    expect(second.locator("#reminder-status")).to_contain_text("changed")
    expect(second.locator("#reminder-rows")).to_contain_text("Acknowledged")
    assert not errors, errors
    second.close()
    first.context.close()
    print("Two-tab attempt deduplication and stale editor passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 768, 375]:
        exercise(browser, width)
    permissions(browser)
    competing_tabs(browser)
    browser.close()
