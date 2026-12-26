import json
import os
from legacy_demo import seed_legacy_demo
from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    p = browser.new_page(viewport={"width": width, "height": 940}, timezone_id="America/Los_Angeles",
                         has_touch=width == 375)
    p.set_default_timeout(4000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.method == "POST" else None)
    p.clock.set_fixed_time("2026-07-15T05:30:00Z")
    p.goto("http://127.0.0.1:8080/")

    def raw(key="sophia.demo.v1"):
        return p.evaluate("k => localStorage[k]", key)

    def write(state):
        p.evaluate("s => localStorage['sophia.demo.v1'] = s", state)

    def shot(name):
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if os.getenv("DAY_SHOTS"):
            p.screenshot(path=f"/workspace/scratch/{name}-{width}.png")

    p.fill("#objective", "Private garden")
    p.fill("#first-action", "Plant beans")
    p.get_by_role("button", name="Confirm", exact=True).click()
    personal = raw("sophia.v1")
    p.once("dialog", lambda d: d.accept())
    seed_legacy_demo(p)
    with p.expect_navigation():
        p.click("#switch-workspace")
    p.click('nav a[href="#/tasks"]')
    expect(p.locator("#tasks h1")).to_be_focused()
    if width == 375:
        p.tap("#day-plan > summary")
    else:
        p.press("#day-plan > summary", "Enter")
    cards = p.locator("#daily-rows article")
    expect(p.locator("#daily-date")).to_have_value("2026-07-15")
    expect(cards).to_have_count(5)
    p.fill("#daily-date", "2026-07-17")
    expect(cards).to_have_count(2)
    seed = raw()
    p.locator("#day-plan").evaluate("e => e.scrollIntoView()")
    shot("preview")
    first = cards.first
    start = first.locator('[type="time"]')
    approve = first.get_by_text("Approve", exact=True)
    start.fill("08:45")
    expect(approve).to_be_disabled()
    first.locator('[type="date"]').fill("2026-07-15")
    start.fill("14:00")
    expect(approve).to_be_disabled()
    first.locator('[type="date"]').fill("2026-07-17")
    start.fill("10:30")
    assert raw() == seed
    stale = json.loads(seed)
    stale["blocks"].append(dict(taskId="route", date="2026-07-17", start=630))
    write(json.dumps(stale))
    approve.click()
    expect(p.locator("#daily-status")).to_contain_text("Conflicts")
    assert json.loads(raw()) == stale
    p.click("#daily-refresh")
    expect(start).to_have_value("10:30")
    expect(approve).to_be_disabled()
    write(seed)
    p.click("#daily-refresh")
    approve.click()
    expect(cards).to_have_count(1)
    p.click("#daily-history button")
    assert json.loads(raw()) == json.loads(seed)
    late = json.loads(seed)
    late["blocks"].append(dict(id="late", taskId="levels", date="2026-07-19", start=630))
    write(json.dumps(late))
    p.click("#daily-refresh")
    expect(cards.last).to_contain_text("After deadline · Replace block on 2026-07-19")
    approve.click()
    approve.click()
    undo = p.locator("#daily-history button")
    expect(undo).to_have_count(2)
    expect(undo.last).to_be_disabled()
    expect(undo.first).to_be_enabled()
    booked = raw()
    busy = json.loads(booked)
    busy["blocks"].append(dict(taskId="route", date="2026-07-19", start=630))
    write(json.dumps(busy))
    undo.first.click()
    expect(p.locator("#daily-status")).to_contain_text("Cannot undo. Conflicts")
    assert raw() == json.dumps(busy)
    expect(undo).to_have_count(2)
    expect(undo.last).to_be_disabled()
    write(booked)
    undo.first.click()
    expect(undo).to_have_count(1)
    expect(undo.first).to_be_enabled()
    expect(undo.first).to_have_accessible_name("Undo scheduling Write up the listening comparison")
    undo.first.click()
    assert json.loads(raw()) == late
    write(seed)
    p.click("#daily-refresh")
    first.get_by_text("Skip", exact=True).click()
    expect(cards).to_have_count(1)
    expect(start).to_have_value("08:00")
    assert json.loads(raw()) == json.loads(seed)
    p.reload()
    p.click("#day-plan > summary")
    expect(cards).to_have_count(5)
    p.fill("#daily-date", "2026-07-17")
    expect(cards).to_have_count(2)
    for _ in range(2):
        if width == 375:
            approve.tap()
        else:
            approve.press("Enter")
    expect(cards).to_have_count(0)
    saved = raw()
    assert len(json.loads(saved)["blocks"]) == len(json.loads(seed)["blocks"]) + 2
    p.reload()
    assert raw() == saved and raw("sophia.v1") == personal
    p.click('nav a[href="#/calendar"]')
    p.fill("#view", "2026-07-17")
    p.click('#modes [value="day"]')
    expect(p.locator("#day")).to_contain_text("Write up the listening comparison")
    expect(p.locator("#day")).to_contain_text("Check peak levels")
    shot("saved")
    assert not errors, errors
    p.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375, 768]:
        exercise(browser, width)
        print(width, "daily planning passed")
    browser.close()
