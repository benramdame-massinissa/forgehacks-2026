import json
from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 850}, timezone_id="America/Los_Angeles")
    page.set_default_timeout(5000)
    page.clock.install(time="2026-07-01T07:59:00Z")
    page.clock.pause_at("2026-07-01T08:00:00Z")
    page.goto("http://127.0.0.1:8080/#/review")
    total = page.locator("#focus-total")
    rows = page.locator("#focus-history li")
    empty = "No focus sessions finished today yet."
    expect(total).to_have_text(empty)
    state = page.evaluate("JSON.parse(localStorage['sophia.v1'])")
    title = "Study" * 40
    state["tasks"][0]["action"] = title
    session = dict(id="one", taskId="lecture", plannedMinutes=25, outcome="completed",
                   startedAt="2026-07-01T06:36:00.000Z", endedAt="2026-07-01T07:01:00.000Z",
                   actualSeconds=1500)
    state["focus"]["sessions"] = [None, session, session, dict(
        session, id="two", taskId="gone", outcome="deferred", actualSeconds=5,
        startedAt="2026-07-01T07:09:55.000Z", endedAt="2026-07-01T07:10:00.000Z")]
    raw = json.dumps(state, indent=2)
    page.evaluate("raw => localStorage.setItem('sophia.v1', raw)", raw)
    page.add_init_script("""window.writes = 0;
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = function(...args) { writes++; return save.apply(this, args); };""")
    page.reload()
    expect(total).to_have_text("25m 5s total · 1 completed · 1 deferred · 0 abandoned")
    expect(rows).to_have_count(2)
    expect(rows.first.locator("strong")).to_have_text("Task unavailable")
    expect(rows.first.locator("span")).to_have_text("Deferred · 5s · 00:10")
    expect(rows.last.locator("strong")).to_have_text(title)
    expect(rows.last.locator("span")).to_have_text("Completed · 25m · 00:01")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.clock.fast_forward(23 * 3600000)
    expect(total).to_have_text(empty)
    page.clock.set_fixed_time("2026-07-01T08:00:00Z")
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    expect(rows).to_have_count(2)
    assert page.evaluate("[writes, localStorage['sophia.v1']]") == [0, raw]
    page.click('nav a[href="#/tasks"]')
    page.locator("#todo .start-task").first.click()
    page.click('[data-outcome="abandoned"]')
    expect(rows).to_have_count(3)
    expect(total).to_contain_text("1 abandoned")
    assert page.evaluate("writes") == 2
    page.close()
    print(f"Daily focus review passed at {width}px")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        exercise(browser, width)
    browser.close()
