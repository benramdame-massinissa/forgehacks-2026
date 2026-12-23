from subprocess import PIPE, Popen
from playwright.sync_api import sync_playwright, expect


def exercise(browser, width, url, configured):
    page = browser.new_page(viewport={"width": width, "height": 850}, timezone_id="UTC")
    page.set_default_timeout(5000)
    page.clock.set_fixed_time("2026-12-26T09:15:00Z")
    page.goto(url + "/#/tasks")
    state = page.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def seed(entries):
        state["tasks"] = []
        state["blocks"] = []
        for task, title, date, start, duration, done in entries:
            state["tasks"].append(dict(id=task, action=title, duration=duration,
                                       elementId="study", done=done))
            state["blocks"].append(dict(taskId=task, date=date, start=start))
        page.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", state)
        page.reload()
        page.wait_for_selector("h1:visible")

    def fits_width():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    today = "2026-12-26"
    full = [(date + str(start), "Busy", date, start, 180, False)
            for date in [today, "2026-12-27"] for start in range(480, 1200, 180)]
    validate = page.get_by_role("button", name="Validate")
    for busy in [False, True]:
        seed(full if busy else [])
        page.click("#assistant summary")
        page.fill("#raw", "Class report")
        page.click("#capture button")
        page.wait_for_selector("#review")
        fits_width()
        message = page.inner_text("#message")
        assert ("AI is not configured" in message) == (not configured)
        assert ("No free slot" in message) == busy
        assert page.input_value("#raw") == "Class report"
        if configured and not busy:
            assert page.input_value("#start") == "09:16"
            assert page.inner_text("#review-title") == "Review proposal"
            assert not message
        else:
            assert page.inner_text("#review-title") == "Manual entry"
            assert page.input_value("#action") == "Class report"
            expect(validate).to_be_disabled()
            page.select_option("#element", "study")
            page.fill("#duration", "35")
            if busy:
                page.fill("#date", today)
                page.fill("#start", "10:00")
                expect(validate).to_be_disabled()
                page.fill("#date", "2026-12-28")
            expect(validate).to_be_enabled()
        assert page.evaluate("JSON.parse(localStorage['sophia.v1'])") == state
        if busy:
            validate.click()
            assert page.evaluate("JSON.parse(localStorage['sophia.v1']).blocks.at(-1).date") == "2026-12-28"

    if configured:
        page.close()
        return

    page.goto(url + "/#/home")
    state.update(onboarding="confirmed", goal=dict(firstTaskId="a", objective="Read",
                                                   endDate="2027-03-20"))

    def cards(entries, first, following):
        seed([(task, title, today, start, 30, done) for task, title, start, done in entries])
        for selector, expected in [("#first-step", first), ("#next", following)]:
            if expected:
                expect(page.locator(selector)).to_be_visible()
                assert page.inner_text(selector).splitlines() == expected
            else:
                expect(page.locator(selector)).to_be_hidden()
        fits_width()

    first = ("a", "Draft", 600, False)
    later = ("b", "Draft", 660, False)
    ongoing = ("c", "Edit", 540, False)
    combined = ["First action · Next action · Draft · 10:00"]
    cards([first, ("x", "Skip", 630, True), later], combined, ["Then · Draft", "11:00"])
    cards([first], combined, None)
    cards([("a", "Draft", 600, True), later], None, ["Next action · Draft", "11:00"])
    cards([first, ongoing], ["First action · Draft"], ["In progress · Edit", "09:00"])
    cards([later, ("a", "Draft", 540, False)], ["First action · In progress · Draft · 09:00"],
          ["Then · Draft", "11:00"])
    cards([("a", "Draft", 690, False), later], ["First action · Draft"],
          ["Next action · Draft", "11:00"])
    page.close()


with Popen(["node", "tests/mock-server.js"], stdout=PIPE, text=True) as server:
    try:
        mock = "http://127.0.0.1:" + server.stdout.readline().strip()
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
            for width in [1280, 375]:
                exercise(browser, width, "http://127.0.0.1:8080", False)
                exercise(browser, width, mock, True)
                print(width, "US-7 fallback matrix and Home cards passed")
            browser.close()
    finally:
        server.terminate()
