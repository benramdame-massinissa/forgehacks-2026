import json
from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 850}, timezone_id="America/Los_Angeles")
    page.set_default_timeout(5000)
    page.clock.install(time="2026-07-06T06:58:00Z")
    page.clock.pause_at("2026-07-06T06:59:00Z")
    page.goto("http://127.0.0.1:8080/#/review")
    state = page.evaluate("JSON.parse(localStorage['sophia.v1'])")
    session = dict(id="one", taskId="a", plannedMinutes=25, outcome="completed",
                   startedAt="2026-07-06T06:57:55.000Z", endedAt="2026-07-06T06:59:00.000Z",
                   actualSeconds=65)
    state["focus"]["sessions"] = [None, session, session]
    raw = json.dumps(state, indent=2)
    page.evaluate("raw => localStorage.setItem('sophia.v1', raw)", raw)
    page.add_init_script("""window.writes = 0;
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = function(...args) { writes++; return save.apply(this, args); };""")
    page.reload()
    summary = page.get_by_text("This week’s focus review", exact=True)
    summary.press("Enter")
    days = page.locator("#weekly-days li")
    expect(days).to_have_count(7)
    expect(page.locator("#weekly-empty")).to_be_hidden()
    total = "1m 5s total · 1 completed · 0 deferred · 0 abandoned"
    expect(page.locator("#weekly-total")).to_have_text(total)
    expect(days.last).to_contain_text(total)
    expect(page.locator("#focus-total")).to_have_text(total)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.clock.fast_forward(60000)
    expect(page.locator("#weekly-empty")).to_be_visible()
    expect(days.first.locator("time")).to_have_attribute("datetime", "2026-07-06")
    expect(days.last.locator("time")).to_have_attribute("datetime", "2026-07-12")
    zero = "0s total · 0 completed · 0 deferred · 0 abandoned"
    expect(days.locator("span")).to_have_text([zero] * 7)
    expect(page.locator("#weekly-total")).to_have_text(zero)
    assert page.evaluate("[writes, localStorage['sophia.v1']]") == [0, raw]
    page.close()
    print(f"Weekly focus review passed at {width}px")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        exercise(browser, width)
    browser.close()
