import os
from playwright.sync_api import expect, sync_playwright


def exercise(browser, width):
    p = browser.new_page(viewport={"width": width, "height": 940}, timezone_id="UTC")
    p.set_default_timeout(5000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.method == "POST" else None)
    p.clock.set_fixed_time("2026-07-14T09:15:00Z")
    p.goto("http://127.0.0.1:8080/#/tasks")
    p.wait_for_selector("#todo .row")

    def read():
        return p.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def write(data):
        p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", data)

    def open_panel():
        p.click("#replan summary")
        p.wait_for_selector("#replan-task option", state="attached")

    base = read()
    p.click("#replan summary")
    expect(p.locator("#replan-empty")).to_be_visible()
    assert read() == base
    today = "2026-07-14"
    # A real manual entry after its deadline can be repaired without editing the task.
    p.click("#replan summary")
    p.click("#add-task")
    p.fill("#task-title", "Map the field sites")
    p.select_option("#task-choice", "study")
    p.select_option("#task-priority", "high")
    p.fill("#task-date", "2026-07-16")
    p.fill("#task-start", "14:00")
    p.fill("#task-due", "2026-07-15")
    p.click("#save-task")
    manual = read()
    open_panel()
    expect(p.locator("#replan-current")).to_contain_text("After deadline")
    expect(p.locator("#replan-date")).to_have_value(today)
    assert read() == manual
    p.click("#replan-confirm")
    assert read()["tasks"] == manual["tasks"]
    p.click('nav a[href="#/calendar"]')
    p.fill("#view", today)
    expect(p.locator("#calendar")).to_contain_text("Map the field sites")
    p.click('nav a[href="#/tasks"]')

    task = dict(id="field", action="Review the North Sea field guide", duration=30,
                elementId="study", done=False, deadline=today, priority="high", sourceNoteId="ecology")
    base["tasks"].append(task)
    base["blocks"].append(dict(taskId="field", date="2026-07-13", start=660))
    write(base)
    p.reload()
    open_panel()
    expect(p.locator("#replan-current")).to_contain_text("Start passed")
    expect(p.locator("#replan-time")).to_have_value("10:00")
    assert p.evaluate("""[document.documentElement, document.querySelector('#replan')].every(
        e => e.scrollWidth <= e.clientWidth + 1)""")
    if os.getenv("REPLAN_SHOTS"):
        p.evaluate("scrollTo(0,0)")
        p.screenshot(path=f"{os.getenv('REPLAN_SHOTS')}/Sophia-US20-{width}.png")
    p.click("#replan-dismiss")
    assert read() == base
    open_panel()
    confirm = p.locator("#replan-confirm")
    feedback = p.locator("#replan-feedback")
    p.fill("#replan-time", "09:40")
    expect(feedback).to_contain_text("Conflicts")
    expect(confirm).to_be_disabled()
    p.fill("#replan-time", "10:30")
    p.fill("#replan-date", "2026-07-15")
    expect(confirm).to_be_disabled()
    p.fill("#replan-date", today)
    stale = read()
    stale["tasks"][-1]["done"] = True
    write(stale)
    confirm.click()
    expect(feedback).to_contain_text("changed")
    assert read() == stale
    write(base)
    p.click("#replan-refresh")
    conflict = read()
    conflict["blocks"][1]["start"] = 610
    write(conflict)
    confirm.click()
    expect(feedback).to_contain_text("Conflicts")
    assert read() == conflict
    write(base)
    p.click("#replan-refresh")
    p.fill("#replan-time", "10:30")
    confirm.click()
    expect(p.locator("#replan-result")).to_contain_text("10:30")
    expect(p.locator("#replan-undo")).to_be_hidden()
    assert read() == dict(base, blocks=base["blocks"][:-1] + [dict(taskId="field", date=today, start=630)])
    base["blocks"].pop()
    write(base)
    open_panel()
    confirm.click()
    p.click("#replan-undo")
    assert read() == base
    base["blocks"].append(dict(taskId="field", date=today, start=720))
    write(base)
    open_panel()
    confirm.click()
    busy = read()
    busy["blocks"][1]["start"] = 720
    write(busy)
    p.click("#replan-undo")
    expect(p.locator("#replan-result")).to_contain_text("Cannot undo")
    assert read() == busy
    write(base)
    open_panel()
    confirm.click()
    expect(p.locator("#replan-undo")).to_be_visible()
    p.reload()
    expect(p.locator("#replan-undo")).to_be_hidden()
    open_panel()
    saved = read()
    p.clock.set_fixed_time("2026-07-14T19:55:00Z")
    confirm.click()
    expect(feedback).to_contain_text("passed")
    p.click("#replan-refresh")
    expect(p.locator("#replan-reason")).to_contain_text("No free")
    expect(confirm).to_be_disabled()
    assert read() == saved and not errors, errors
    p.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        exercise(browser, width)
        print(width, "replanning passed")
    browser.close()
