from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    p = browser.new_page(viewport={"width": width, "height": 850}, timezone_id="UTC")
    p.set_default_timeout(5000)
    p.clock.set_fixed_time("2026-07-14T08:00:00Z")
    p.goto("http://127.0.0.1:8080/#/tasks")

    def read():
        return p.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def seed(state):
        p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", state)
        p.reload()

    def fits():
        assert p.evaluate("""document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('dialog[open]')].every(d => d.scrollWidth <= d.clientWidth)""")

    s = read()
    s["elements"].append(dict(id="custom", group="Projects", name="Exhibition"))
    s["elements"][1]["archived"] = True
    s["blocks"][1]["date"] = "2026-07-13"
    s["blocks"][0]["id"] = "original"
    s["goal"] = dict(firstTaskId="lecture", objective="Design", targetDate="2026-09-10")
    seed(s)
    assert read() == s
    p.click("#assistant summary")
    p.fill("#raw", "Keep this draft")
    p.keyboard.press("Alt+n")
    expect(p.locator("#task-title")).to_be_focused()
    p.keyboard.press("Escape")
    assert read() == s
    p.click("#add-task")
    assert p.locator('#task-choice option[value="study"]').count() == 0
    p.fill("#task-title", "Print proofs")
    p.select_option("#task-choice", "custom")
    assert p.input_value("#task-start") == "08:01"
    p.fill("#task-start", "09:15")
    fits()
    p.press("#task-title", "Enter")
    expect(p.locator("#task-error")).to_contain_text("free time")
    assert read() == s
    p.click("#free-slot")
    assert p.input_value("#task-start") == "10:00"
    assert read() == s
    p.press("#task-title", "Enter")
    created = read()
    assert len(created["tasks"]) == len(created["blocks"]) == 3
    assert created["tasks"][-1]["elementId"] == "custom"
    assert created["blocks"][-1]["taskId"] == created["tasks"][-1]["id"]
    assert p.input_value("#raw") == "Keep this draft"
    p.click("#assistant summary")
    p.click('[data-id="lecture"] .task-edit')
    assert p.input_value("#task-choice") == "study"
    p.fill("#task-length", "65")
    p.click("#save-task")
    expect(p.locator("#task-error")).to_contain_text("free time")
    assert p.input_value("#task-start") == "09:00" and read() == created
    p.fill("#task-title", "Revised class")
    p.fill("#task-date", "2026-07-15")
    p.click("#save-task")
    edited = read()
    assert edited["tasks"][0] == dict(created["tasks"][0], action="Revised class", duration=65)
    assert edited["blocks"][0] == dict(created["blocks"][0], date="2026-07-15")
    assert edited["goal"] == s["goal"] and edited["focus"] == s["focus"]
    expect(p.locator(".task-group h2")).to_have_text(["Overdue1", "Today1", "Upcoming1"])
    p.keyboard.press("Alt+Shift+f")
    expect(p.locator("#task-search")).to_be_focused()
    p.fill("#task-search", "exhibition")
    expect(p.locator("#task-count")).to_have_text("1 task · 30m")
    p.select_option("#task-element", "study")
    expect(p.locator("#todo")).to_contain_text("No matching tasks")
    expect(p.locator("#task-count")).to_have_text("0 tasks · 0m")
    p.click("#reset-tasks")
    p.select_option("#task-element", "study")
    expect(p.locator("#todo .row")).to_have_count(1)
    p.click("#reset-tasks")
    p.get_by_label("Complete Revised class").press("Space")
    assert read()["tasks"][0]["done"]
    assert read()["blocks"] == edited["blocks"]
    assert not p.locator("#todo details").evaluate("d => d.open")
    p.click('#task-status [value="done"]')
    expect(p.locator("#task-count")).to_have_text("1 task · 1h 5m")
    p.get_by_label("Complete Revised class").press("Space")
    assert read() == edited
    fits()
    seed(dict(edited, tasks=[], blocks=[], goal=None))
    expect(p.locator("#todo")).to_contain_text("Plan your first task")
    fits()
    p.close()
    print(width, "US-12 Tasks passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375, 768, 1024]:
        exercise(browser, width)
    browser.close()
