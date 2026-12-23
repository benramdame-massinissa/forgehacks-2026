from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 850})
    page.set_default_timeout(6000)
    page.goto("http://127.0.0.1:8080/#/para")

    def fit():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    def stored():
        return page.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def go(name):
        page.locator("nav").get_by_role("link", name={"Tasks": "Todo", "PARA": "P.A.R.A"}.get(name, name)).click()
        expect(page.get_by_role("heading", level=1)).to_have_text(name)

    def options(count):
        for field in ["element", "first-element"]:
            expect(page.locator(f'#{field} option[value="{eid}"]')).to_have_count(count)
            expect(page.locator(f'#{field} option[value="past"]')).to_have_count(0)

    page.press("#add-element", "Enter")
    fit()
    page.fill("#edit-name", "   ")
    page.press("#edit-name", "Enter")
    expect(page.locator("#edit-error")).to_contain_text("name")
    page.fill("#edit-name", "  " + "W" * 76 + "  ")
    page.dblclick("#save-element")
    assert len(stored()["elements"]) == 6
    eid = stored()["elements"][-1]["id"]
    options(1)
    fit()
    page.reload()
    go("Home")
    page.click("#quick-capture")
    expect(page.locator("#raw")).to_be_focused()
    assert len(stored()["tasks"]) == 2
    page.select_option("#mode", "manual")
    page.fill("#raw", "Send plans")
    page.press("#raw", "Enter")
    page.select_option("#element", eid)
    page.fill("#duration", "20")
    page.fill("#date", "2099-01-01")
    page.fill("#start", "15:00")
    fit()
    page.click("#review button")
    linked = stored()
    assert linked["tasks"][-1]["elementId"] == eid
    assert linked["blocks"][-1]["taskId"] == linked["tasks"][-1]["id"]
    page.fill("#raw", "Second draft")
    page.press("#raw", "Enter")
    page.select_option("#element", eid)
    go("PARA")
    page.click(f'#para button[value="{eid}"]')
    page.fill("#edit-name", "Trip")
    page.select_option("#edit-group", "Areas")
    page.press("#edit-name", "Enter")
    assert page.input_value("#element") == eid
    expect(page.locator("#para article").nth(1)).to_contain_text("Areas 3")
    go("Home")
    page.select_option("#first-element", eid)
    go("PARA")
    page.get_by_role("button", name="Manage Trip").click()
    page.click("#archive-element")
    options(0)
    expect(page.locator("#first-element")).to_have_value("")
    go("Tasks")
    expect(page.locator("#element")).to_have_value("")
    expect(page.locator("#action")).to_have_value("Second draft")
    expect(page.locator("#message")).to_contain_text("unavailable")
    page.reload()
    expect(page.locator("#todo")).to_contain_text("Trip")
    options(0)
    for key in ["tasks", "blocks"]:
        assert stored()[key] == linked[key]
    page.get_by_label("Complete Send plans").check()
    go("PARA")
    page.get_by_role("button", name="Restore Trip").click()
    page.reload()
    expect(page.locator("#para article").nth(1)).to_contain_text("1 of 1 task done")
    page.check("#linked-only")
    page.fill("#find-element", "not in catalog")
    expect(page.locator("#matches")).to_contain_text("No matches")
    page.fill("#find-element", "  TRIP ")
    expect(page.locator("#matches")).to_have_text("1 match")
    page.press("#para summary", "Enter")
    expect(page.locator("#para li")).to_contain_text("Send plans")
    fit()
    page.click("#para li a")
    expect(page.locator("#view")).to_have_value("2099-01-01")
    expect(page.locator("#calendar")).to_contain_text("Send plans")
    go("PARA")
    expect(page.locator("#para li")).to_be_visible()
    assert stored()["elements"][-1] == dict(id=eid, name="Trip", group="Areas", archived=False)
    options(1)
    fit()
    page.close()
    print(width, "PARA passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        exercise(browser, width)
    browser.close()
