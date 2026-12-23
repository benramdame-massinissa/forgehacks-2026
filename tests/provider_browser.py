from subprocess import Popen, PIPE
from playwright.sync_api import sync_playwright


def exercise(browser, url, width):
    page = browser.new_page(viewport={"width": width, "height": 850})
    page.set_default_timeout(5000)
    page.goto(url)
    page.locator("nav").get_by_role("link", name="Todo").click()
    page.get_by_role("heading", name="Tasks", exact=True).wait_for()
    page.wait_for_selector("#todo .row")
    page.click("#assistant summary")
    before = page.evaluate("JSON.stringify(localStorage)")

    def capture(raw):
        page.fill("#raw", raw)
        page.click("#capture button")
        page.wait_for_selector("#review")
        assert page.input_value("#raw") == raw
        assert page.evaluate("JSON.stringify(localStorage)") == before
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    def manual(raw):
        capture(raw)
        assert page.input_value("#action") == raw
        for field in ["element", "duration", "date", "start"]:
            assert not page.input_value("#" + field)
        assert page.inner_text("#review-title") == "Manual entry"
        assert "manually" in page.inner_text("#message")
        assert "Could not get a usable proposal." in page.inner_text("#message")
        assert "not configured" not in page.inner_text("#message")

    manual("Invalid proposal")
    manual("Network failure")
    page.route("**/api/propose", lambda route: route.fulfill(json={
        "action": "Unexpected action", "duration": 30, "elementId": "study",
        "slot": {"date": page.input_value("#view"), "start": 540}
    }))
    manual("Conflicting slot")
    page.unroute("**/api/propose")
    capture("Class report")
    assert page.input_value("#action") == "Draft the report outline"
    assert page.input_value("#duration") == "35"
    assert page.input_value("#element") == "study"
    assert page.input_value("#start")
    # Another tab books exactly the proposed time before Validate.
    page.evaluate("""() => {
        const state = JSON.parse(localStorage.getItem('sophia.v1'));
        const [h,m] = document.querySelector('#start').value.split(':').map(Number);
        state.tasks.push({id:'other', action:'Other booking', elementId:'study',
                          duration:35, done:false});
        state.blocks.push({taskId:'other', date:document.querySelector('#date').value,
                           start:h*60+m});
        localStorage.setItem('sophia.v1', JSON.stringify(state));
    }""")
    before = page.evaluate("JSON.stringify(localStorage)")
    page.click("#review button")
    assert "free time" in page.inner_text("#message")
    assert page.input_value("#raw") == "Class report"
    assert page.evaluate("JSON.stringify(localStorage)") == before
    capture("Class report")
    page.fill("#action", "Write report introduction")
    page.select_option("#element", "studio")
    page.click("#review button")
    page.get_by_label("Complete Write report introduction").check()
    page.reload()
    assert page.get_by_label("Complete Write report introduction").is_checked()
    assert page.evaluate("""async () => {
        const { progress } = await import("/domain.js");
        return progress(JSON.parse(localStorage.getItem("sophia.v1")), "studio");
    }""") == [1, 1]
    before = page.evaluate("JSON.stringify(localStorage)")
    page.click("#assistant summary")
    page.select_option("#mode", "manual")
    page.route("**/api/propose", lambda route: route.abort())
    capture("Call coach")
    assert not page.inner_text("#message")
    page.select_option("#element", "club")
    page.fill("#duration", "15")
    page.click("#review button")
    page.locator("nav").get_by_role("link", name="Calendar").click()
    page.get_by_role("heading", name="Calendar", exact=True).wait_for()
    assert "Call coach" in page.inner_text("#calendar")
    assert page.locator("#todo .row").count() == 5
    page.close()
    print(width, "mock, fallback and manual passed")


with Popen(["node", "tests/mock-server.js"], stdout=PIPE, text=True) as server:
    try:
        url = "http://127.0.0.1:" + server.stdout.readline().strip()
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
            for width in [1280, 375]:
                exercise(browser, url, width)
            browser.close()
    finally:
        server.terminate()
