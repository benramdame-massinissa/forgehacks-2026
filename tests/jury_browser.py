"""Rehearse the offline jury script in a fresh planner without seeding storage."""
from playwright.sync_api import expect, sync_playwright


def exercise(browser, width):
    p = browser.new_page(viewport={"width": width, "height": 850}, timezone_id="Europe/Brussels")
    p.set_default_timeout(5000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.method == "POST" else None)
    p.goto("http://127.0.0.1:8080")

    def read():
        return p.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def go(route):
        p.click(f'nav a[href="#/{route}"]')
        expect(p.locator('nav [aria-current="page"]')).to_have_attribute("href", "#/" + route)
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")

    p.fill("#objective", "Finish my ecology thesis")
    p.fill("#first-action", "Choose a coastal site")
    p.get_by_role("button", name="Confirm", exact=True).click()
    assert read()["goal"]["objective"] == "Finish my ecology thesis"
    go("para")
    p.click('.open-book[data-owner="study"]')
    p.click("#new-note")
    p.fill("#note-title", "Tidal pools · Reading list")
    action = "Review the North Sea field guide"
    p.fill("#note-body", "Keep these references for the ecology thesis.\n- " + action)
    p.click("#save-note")
    before = read()
    p.click("#file-note")
    expect(p.locator("#file-target")).to_have_value("library")
    assert read() == before
    p.click("#file-approve")
    assert read()["notes"][0]["elementId"] == "library"
    p.click("#undo-file")
    assert read()["notes"][0]["elementId"] == "study"
    p.click("#dismiss-file")

    restored = read()
    p.click("#plan-note")
    p.click("#offline-plan")
    expect(p.locator(".plan-card")).to_have_count(1)
    date = p.input_value('.plan-card [name="date"]')
    assert read() == restored
    p.click(".plan-card button[type=submit]")
    saved = read()
    task = saved["tasks"][-1]
    assert task["sourceNoteId"] == restored["notes"][0]["id"]
    assert task["action"] == action and task["duration"] == 30
    assert saved["tasks"][:-1] == restored["tasks"]
    assert saved["blocks"][:-1] == restored["blocks"]
    assert saved["blocks"][-1]["taskId"] == task["id"] and saved["blocks"][-1]["date"] == date
    p.click("#exit-plan")
    p.click("#leave-book")
    go("tasks")
    row = p.locator("#todo .row").filter(has_text=action)
    expect(row).to_be_visible()
    go("calendar")
    p.fill("#view", date)
    expect(p.locator("#calendar")).to_contain_text(action)
    go("tasks")
    row.locator(".start-task").click()
    p.click('[data-outcome="completed"]')
    go("review")
    expect(p.locator("#focus-history")).to_contain_text(action)
    p.click("#weekly-review summary")
    assert read()["focus"]["sessions"][-1]["taskId"] == task["id"]
    assert not errors, errors
    p.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        exercise(browser, width)
        print(width, "offline jury walkthrough passed")
    browser.close()
