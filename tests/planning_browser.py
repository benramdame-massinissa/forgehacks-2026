from os import getenv
from subprocess import Popen, PIPE
from playwright.sync_api import sync_playwright, expect


def exercise(browser, url, width):
    p = browser.new_page(viewport={"width": width, "height": 900}, timezone_id="UTC")
    p.set_default_timeout(5000)
    p.clock.set_fixed_time("2026-07-14T08:00:00Z")
    p.goto(url + "/#/tasks")
    p.wait_for_selector("#todo .row")

    def read():
        return p.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def write(state):
        p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", state)

    def shot(name):
        assert p.evaluate("""document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('dialog[open]')].every(d => d.scrollWidth <= d.clientWidth)""")
        if getenv("SOPHIA_SHOTS") and width in [375, 1280]:
            if name in ["Capture", "Calendar", "Todo"]:
                p.evaluate("scrollTo(0,0)")
                p.wait_for_timeout(300)
            p.screenshot(path=f"{getenv('SOPHIA_SHOTS')}/US14-{name}-{width}.png", full_page=name not in ["Quick", "Edit"])

    s = read()
    s["elements"].append(dict(id="art", name="Summer exhibition", group="Projects", notes="private"))
    write(s)
    p.reload()
    p.keyboard.press("Alt+n")
    p.fill("#task-title", "Collect frames from the workshop")
    p.select_option("#task-choice", "art")
    p.fill("#task-start", "11:00")
    p.fill("#task-due", "2026-07-13")
    p.select_option("#task-priority", "high")
    shot("Quick")
    p.press("#task-title", "Enter")
    expect(p.locator("#todo .late")).to_contain_text("Past due")
    expect(p.locator("#todo .warning")).to_contain_text("Scheduled after deadline")
    original = read()
    p.click("#assistant summary")
    p.fill("#raw", "Prepare exhibition")
    p.press("#raw", "Enter")
    expect(p.locator("#element")).to_have_value("art")
    assert original == read()
    p.fill("#due", "2026-07-14")
    p.select_option("#priority", "medium")
    shot("Capture")
    p.click("#review button")
    p.click("#assistant summary")
    expect(p.locator("#todo .due-now")).to_have_text("Due today")
    p.select_option("#task-sort", "priority")
    expect(p.locator(".task-name").first).to_contain_text("Collect frames")
    p.select_option("#task-sort", "deadline")
    expect(p.locator(".task-name").nth(1)).to_contain_text("Select prints")
    p.evaluate("scrollTo(0,0)")
    shot("Todo")
    p.locator("nav").get_by_text("Calendar").click()
    expect(p.locator("#calendar .warning")).to_have_count(1)
    expect(p.locator("#calendar .high")).to_have_count(1)
    shot("Calendar")
    p.click(".deadline-link")
    expect(p.locator("#calendar .agenda-event").filter(has_text="Collect frames")).to_be_focused()
    p.locator("#calendar .high").click()
    assert p.input_value("#task-due") == "2026-07-13"
    p.fill("#task-due", "2026-07-17")
    p.select_option("#task-priority", "low")
    shot("Edit")
    before = read()
    p.fill("#task-start", "09:15")
    p.click("#save-task")
    assert before == read()
    p.fill("#task-start", "11:00")
    p.click("#save-task")
    assert before["blocks"] == read()["blocks"]
    expect(p.locator("#calendar .warning")).to_have_count(0)
    expect(p.locator("#calendar .low")).to_have_count(1)
    p.locator("nav").get_by_text("Todo").click()
    p.click("#assistant summary")
    p.fill("#raw", "Prepare exhibition")
    original = read()

    def intercept(route):
        payload = route.request.post_data_json
        assert set(payload) == {"raw", "busy", "time", "catalog"}
        assert payload["catalog"][-1] == dict(id="art", name="Summer exhibition", group="Projects")
        assert "private" not in route.request.post_data
        result = route.fetch().json()
        if change == "unknown":
            result["elementId"] = "missing"
        else:
            changed = read()
            changed["elements"][-1][change] = True if change == "archived" else "New name"
            write(changed)
        route.fulfill(json=result)

    p.route("**/api/propose", intercept)
    for change in ["name", "archived", "unknown"]:
        write(original)
        p.press("#raw", "Enter")
        expect(p.locator("#review-title")).to_have_text("Manual entry")
        expect(p.locator("#review")).to_be_visible()
        assert p.input_value("#action") == p.input_value("#raw") == "Prepare exhibition"
        assert not p.input_value("#element")
        assert read()["tasks"] == original["tasks"]
    p.unroute("**/api/propose")
    write(original)
    p.press("#raw", "Enter")
    expect(p.locator("#element")).to_have_value("art")
    write({**original, "elements": []})
    p.click("#review button")
    assert read()["tasks"] == original["tasks"]
    expect(p.locator("#review-title")).to_have_text("Manual entry")
    p.press("#raw", "Enter")
    expect(p.locator("#message")).to_contain_text("Create or restore")
    assert not p.input_value("#element")
    # A higher priority on a later day must not leapfrog tomorrow's block.
    future = read()
    future["elements"] = original["elements"]
    future["blocks"][0]["date"] = "2026-07-15"
    future["blocks"][1]["date"] = "2026-07-16"
    future["tasks"][1]["priority"] = "high"
    write(future)
    p.reload()
    p.select_option("#task-sort", "priority")
    expect(p.locator('[data-group="Upcoming"] .task-name').first).to_contain_text("Attend design class")
    p.close()
    print(width, "connected planning passed")


with Popen(["node", "tests/mock-server.js"], stdout=PIPE, text=True) as server:
    try:
        url = "http://127.0.0.1:" + server.stdout.readline().strip()
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
            for width in [1280, 375, 768, 1024]:
                exercise(browser, url, width)
            browser.close()
    finally:
        server.terminate()
