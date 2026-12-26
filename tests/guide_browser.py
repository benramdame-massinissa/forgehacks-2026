import os
from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    p = browser.new_page(viewport=dict(width=width, height=900), timezone_id="America/New_York")
    p.set_default_timeout(4000)
    p.clock.set_fixed_time("2026-03-08T04:55:00Z")
    calls = []
    p.on("request", lambda r: calls.append(r.url) if r.resource_type in ("fetch", "xhr") else None)
    p.goto("http://127.0.0.1:8080")
    def stored():
        return p.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def snapshot(name):
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if os.getenv("GUIDE_SHOTS"):
            p.locator("#goal").screenshot(path=f"/workspace/Sophia-{name}-{width}.png")

    initial = stored()
    snapshot("welcome")
    p.locator("#begin").press("Enter")
    p.click("#chapters button:nth-child(5)")
    p.click("#learned")
    p.click("#pause")
    paused = stored()
    p.reload()
    assert stored() == paused
    p.click("#begin")
    expect(p.locator("#sample mark")).to_be_visible()
    snapshot("guide")
    p.clock.set_fixed_time("2026-03-08T05:05:00Z")
    p.reload()
    expect(p.locator("#lesson-day")).to_contain_text("Rhythm")
    assert stored()["guide"]["done"] == [4]
    p.click("#save-guide summary")
    assert {k: v for k, v in stored().items() if k != "guide"} == initial
    p.click("#create-guide")
    p.reload()
    assert len(stored()["notes"]) == 7
    expect(p.locator("#save-guide")).to_be_hidden()
    for stage, route in [(5, "para"), (3, "para"), (6, "calendar"), (2, "tasks"), (4, "tasks")]:
        p.click(f"#chapters button:nth-child({stage})")
        p.click("#try")
        p.wait_for_url("**/#/" + route)
        if stage == 4:
            expect(p.locator("#raw")).to_be_focused()
        p.click('nav a[href="#/home"]')
    p.click("#chapters button:nth-child(6)")
    p.click("#focus-link")
    p.wait_for_url("**/#/tasks")
    p.click('nav a[href="#/home"]')
    p.click("#chapters button:nth-child(7)")
    p.click("#try")
    expect(p.locator("#weekly-review")).to_have_attribute("open", "")
    p.click('nav a[href="#/home"]')
    p.click("#pause")
    p.click("#skip")
    p.reload()
    p.click("#begin")
    p.click("#chapters button:first-child")
    p.click("#try")
    expect(p.locator("#objective")).to_be_focused()
    p.click("#pause")
    p.fill("#objective", "Publish three case studies")
    p.fill("#first-action", "Sketch two layouts")
    p.click("#onboarding button:first-of-type")
    expect(p.locator("#cycle")).to_contain_text("Week 1")
    before = stored()
    p.click("#edit-goal")
    p.fill("#revised", "Publish a design portfolio")
    assert stored() == before
    p.click("#revision button:first-of-type")
    p.reload()
    before["goal"]["objective"] = "Publish a design portfolio"
    assert stored() == before and not calls
    snapshot("goal")
    p.close()
    print(width, "guide passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375, 768, 1024]:
        exercise(browser, width)
    browser.close()
