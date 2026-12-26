from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 850},
                            timezone_id="America/New_York")
    page.set_default_timeout(5000)
    page.clock.set_fixed_time("2026-01-01T15:00:00Z")
    calls = []
    page.on("request", lambda r: calls.append(r.url) if r.resource_type in ("fetch", "xhr") else None)
    page.goto("http://127.0.0.1:8080")

    def stored():
        return page.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def go(name):
        page.locator("nav").get_by_role("link", name={"Tasks": "Todo", "PARA": "P.A.R.A"}.get(name, name), exact=True).click()
        expect(page.get_by_role("heading", level=1)).to_have_text(name)

    form = page.locator("#onboarding")
    expect(form).to_be_visible()
    initial = stored()
    assert len(initial["tasks"]) == 2 and "onboarding" not in initial
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert [page.input_value("#first-" + field) for field in
            ["element", "duration", "date", "start"]] == ["studio", "25", "2026-01-01", "10:01"]
    page.fill("#objective", "Draft")
    for name in ["Tasks", "Calendar", "PARA", "Home"]:
        go(name)
    page.reload()
    expect(form).to_be_visible()
    assert stored() == initial and not page.input_value("#objective")
    page.click("#skip")
    page.reload()
    expect(form).to_be_hidden()
    dismissed = dict(initial, onboarding="dismissed")
    assert stored() == dismissed
    page.click("#reopen")
    page.fill("#objective", "Write my thesis")
    page.fill("#first-action", "Read sources")
    assert stored() == dismissed
    page.evaluate("""s => {
        s.blocks[1].start = 601;
        localStorage.setItem('sophia.v1', JSON.stringify(s));
    }""", dismissed)
    latest = stored()
    confirm = page.get_by_role("button", name="Confirm")
    confirm.click()
    expect(page.locator("#goal-message")).to_contain_text("free time")
    assert stored() == latest
    for time in ["07:59", "19:36"]:
        page.fill("#first-start", time)
        confirm.click()
        expect(page.locator("#goal-message")).to_contain_text("free time")
        assert stored() == latest
    page.click("#opening")
    assert page.input_value("#first-start") == "11:01"
    assert stored() == latest
    page.fill("#first-start", "12:00")
    confirm.click()
    saved = stored()
    for key in ["tasks", "blocks"]:
        assert saved[key][:-1] == latest[key]
    assert saved["goal"] == {"objective": "Write my thesis", "endDate": "2026-03-26",
                             "firstTaskId": saved["tasks"][-1]["id"]}
    assert saved["blocks"][-1]["taskId"] == saved["goal"]["firstTaskId"]
    assert saved["onboarding"] == "confirmed"
    page.reload()
    expect(form).to_be_hidden()
    expect(page.locator("#then")).to_contain_text("Read sources")
    expect(page.locator("#next")).to_contain_text("volleyball")
    go("Tasks")
    page.get_by_label("Complete Read sources").check()
    go("Home")
    expect(page.locator(".today")).not_to_contain_text("Read sources")
    expect(page.locator("#primary-goal h2")).to_have_text("Write my thesis")
    expect(page.locator("#primary-due")).to_have_text("By 26 Mar 2026")
    expect(page.locator("#next")).to_contain_text("volleyball")
    assert stored()["goal"] == saved["goal"] and not calls
    def reload_with(state):
        page.evaluate("s => localStorage.setItem('sophia.v1', JSON.stringify(s))", state)
        page.reload()

    saved["goal"]["firstTaskId"] = "missing"
    reload_with(saved)
    expect(page.locator("#then")).to_contain_text("Read sources")
    page.click("#see-plan")
    expect(page.locator("#goal-plan")).not_to_contain_text("Read sources")
    expect(page.locator("#plan-empty")).to_contain_text("No tasks linked")
    page.click("#plan-close")
    expect(page.locator("#primary-goal h2")).to_have_text("Write my thesis")
    expect(page.locator("#primary-due")).to_have_text("By 26 Mar 2026")
    initial["elements"][0]["archived"] = True
    reload_with(initial)
    expect(page.locator("#first-element")).to_have_value("study")
    initial["elements"] = initial["elements"][1:]
    reload_with(initial)
    expect(page.locator("#first-element")).to_have_value("study")
    initial["elements"] = initial["elements"][-1:]
    reload_with(initial)
    expect(confirm).to_be_disabled()
    expect(page.locator("#element-note")).to_contain_text("No active PARA element")
    assert stored() == initial
    page.close()
    print(width, "onboarding passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        exercise(browser, width)
    browser.close()
