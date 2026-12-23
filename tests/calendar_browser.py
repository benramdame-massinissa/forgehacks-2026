from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    p = browser.new_page(viewport={"width": width, "height": 850}, timezone_id="America/New_York")
    p.set_default_timeout(5000)
    p.clock.set_fixed_time("2026-07-14T15:24:00Z")
    p.goto("http://127.0.0.1:8080/#/calendar")

    def read():
        return p.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def fits():
        assert p.evaluate("""document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('dialog[open]')].every(d => d.scrollWidth <= d.clientWidth)""")

    s = read()
    s["elements"].append(dict(id="custom", group="Projects", name="Exhibition"))
    s["elements"][1]["archived"] = True
    s["blocks"][0]["id"] = "original"
    s["goal"] = dict(firstTaskId="lecture", objective="Design", endDate="2026-09-10")
    s["focus"]["sessions"].append(dict(id="session", taskId="lecture", plannedMinutes=10,
        startedAt="2026-07-14T13:00:00.000Z", endedAt="2026-07-14T13:10:00.000Z",
        outcome="completed", actualSeconds=600))
    p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", s)
    p.reload()
    p.evaluate("""() => {
        window.writes = 0;
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function(...args) { window.writes++; return set.apply(this, args); };
    }""")
    expect(p.locator("#now-line")).to_have_text("11:24")
    expect(p.locator(".cal-col:visible")).to_have_count(1 if width == 375 else 7)
    for mode in ["month", "day", "week"]:
        p.click(f'#modes [value="{mode}"]')
        p.click("#next-week")
        expect(p.locator("#now-line")).to_have_count(0)
        p.click("#previous-week")
        p.click("#today-btn")
        fits()
    p.select_option("#cal-filter", "study")
    expect(p.locator("#calendar .agenda-event")).to_have_count(1)
    p.click("#new-block")
    assert not p.locator('#task-choice option[value="study"]').count()
    p.keyboard.press("Escape")
    p.select_option("#cal-filter", "custom")
    expect(p.locator("#calendar")).to_have_text("No blocks scheduled.")
    slot = p.locator(".chosen .slot").first
    slot.press("ArrowDown")
    p.keyboard.press("ArrowDown")
    p.keyboard.press("Enter")
    assert p.input_value("#task-start") == "10:00"
    p.keyboard.press("Escape")
    p.locator(".chosen .slot").nth(2).click(position={"x": 12, "y": 12})
    assert p.input_value("#task-start") == "10:00"
    assert p.input_value("#task-date") == "2026-07-14"
    assert p.input_value("#task-choice") == "custom"
    p.fill("#task-title", "Print proofs")
    fits()
    assert read() == s and p.evaluate("writes") == 0
    p.click("#save-task")
    created = read()
    assert len(created["tasks"]) == len(created["blocks"]) == 3
    assert created["tasks"][-1]["elementId"] == "custom"
    assert created["blocks"][-1]["taskId"] == created["tasks"][-1]["id"]
    assert created["blocks"][-1]["start"] == 600
    p.select_option("#cal-filter", "")
    p.click('#modes [value="month"]')
    if width > 375:
        expect(p.locator(".more")).to_have_text("+1 more")
        p.click(".more")
    else:
        p.click(".cal-cell [aria-pressed=true]")
        expect(p.locator("#task-dialog")).to_be_visible()
        p.keyboard.press("Escape")
        p.click('#modes [value="day"]')
    p.click('.timed[data-block-task="lecture"]')
    assert p.input_value("#task-choice") == "study"
    for start in ["10:10", "19:30", "07:59"]:
        p.fill("#task-start", start)
        p.click("#save-task")
        expect(p.locator("#task-error")).to_contain_text("free time")
        assert read() == created
    p.fill("#task-date", "2026-07-15")
    p.fill("#task-start", "12:15")
    p.fill("#task-title", "Design workshop")
    p.fill("#task-length", "45")
    p.click("#save-task")
    created["tasks"][0].update(action="Design workshop", duration=45)
    created["blocks"][0].update(date="2026-07-15", start=735)
    assert read() == created
    expect(p.locator("#calendar")).to_contain_text("12:15–13:00")
    p.locator("nav").get_by_role("link", name="Todo").click()
    p.get_by_label("Complete Design workshop").check()
    created["tasks"][0]["done"] = True
    assert read() == created
    p.close()
    print(width, "US-13 Calendar passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375, 768, 1024]:
        exercise(browser, width)
    browser.close()
