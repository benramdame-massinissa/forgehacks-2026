from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 850}, timezone_id="UTC")
    page.set_default_timeout(5000)
    page.clock.set_fixed_time("2026-07-01T08:30:00Z")
    page.goto("http://127.0.0.1:8080/#/home")

    def read():
        return page.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def seed(state):
        page.evaluate("s => localStorage.setItem('sophia.v1', JSON.stringify(s))", state)

    def fits():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    def finish(outcome):
        page.click(f'[data-outcome="{outcome}"]')

    page.wait_for_selector("#next-focus button")
    original = read()
    original.pop("focus")
    original.update(onboarding="confirmed", goal=dict(firstTaskId="lecture",
                    objective="Learn", endDate="2026-09-23"))
    seed(original)
    page.reload()
    expect(page.locator(".today button", has_text="Start focus session")).to_have_count(1)
    page.locator("#next-focus button").press("Enter")
    active = read()
    assert active["focus"]["active"]["taskId"] == "lecture"
    expect(page.locator("#next-focus button")).to_be_disabled()
    fits()
    page.clock.set_fixed_time("2026-07-01T09:30:05Z")
    page.reload()
    expect(page.locator("#focus-time")).to_have_text("60:05 elapsed · 60 min planned · Overrun +0:05")
    assert read() == active
    fits()
    page.click('nav a[href="#/tasks"]')
    expect(page.locator("#todo .start-task:disabled")).to_have_count(2)
    fits()
    page.click("#back-focus")
    expect(page.locator("#focus-title")).to_be_focused()
    page.evaluate("""() => {
      window.writes = 0;
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = function(...args) {
        window.writes++;
        return save.apply(this, args);
      };
      window.repeatFinish = document.querySelector('[data-outcome=completed]').onclick;
    }""")
    finish("completed")
    done = read()
    assert done["tasks"][0]["done"] and done["blocks"] == original["blocks"]
    assert done["focus"]["sessions"][0]["actualSeconds"] == 3605
    page.evaluate("repeatFinish()")
    assert page.evaluate("writes") == 1 and read() == done

    page.click('nav a[href="#/tasks"]')
    page.evaluate("() => { window.repeatStart = document.querySelector('#todo .start-task').onclick; }")
    page.click("#todo .start-task")
    expect(page.locator("#focus-title")).to_contain_text("volleyball")
    page.evaluate("repeatStart()")
    page.evaluate("repeatFinish()")
    assert page.evaluate("writes") == 2
    for outcome in ["deferred", "abandoned"]:
        before = read()
        finish(outcome)
        after = read()
        history = after.pop("focus")
        assert after == without_focus(before)
        assert history["active"] is None and history["sessions"][-1]["outcome"] == outcome
        assert history["sessions"][:-1] == before["focus"]["sessions"]
        page.click("#next-focus button")

    for missing in [False, True]:
        latest = read()
        if missing:
            latest["tasks"].pop()
            seed(latest)
            page.reload()
            expect(page.locator("#focus-title")).to_contain_text("Unavailable task")
        else:
            latest["tasks"][1]["done"] = True
            seed(latest)
        finish("completed")
        result = read()
        assert without_focus(result) == without_focus(latest)
        assert len(result["focus"]["sessions"]) == len(latest["focus"]["sessions"]) + 1
        if not missing:
            latest["tasks"][1]["done"] = False
            latest["focus"] = result["focus"]
            seed(latest)
            page.reload()
            page.click("#next-focus button")
    page.close()
    print(width, "focus passed")


def without_focus(state):
    return {key: value for key, value in state.items() if key != "focus"}


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        exercise(browser, width)
    browser.close()
