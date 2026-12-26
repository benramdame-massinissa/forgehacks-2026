from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 850})
    page.set_default_timeout(5000)
    page.goto("http://127.0.0.1:8080")

    def check(name, focused=True):
        expect(page.locator("nav [aria-current=page]")).to_have_text({"Tasks": "Todo", "PARA": "P.A.R.A"}.get(name, name))
        heading = page.get_by_role("heading", level=1)
        expect(heading).to_have_text(name)
        if focused:
            expect(heading).to_be_focused()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if name == "Home":
            expect(page.locator("main > :visible")).to_have_id("home")
            expect(page.locator("#home h1, #home > #goal, #home #next")).to_have_count(3)
            expect(page.locator("#next")).to_be_visible()

    def go(name):
        page.locator("nav").get_by_role("link", name={"Tasks": "Todo", "PARA": "P.A.R.A"}.get(name, name)).press("Enter")
        check(name)

    def stored():
        return page.evaluate("JSON.parse(localStorage['sophia.v1'])")

    check("Home", False)
    initial = stored()
    expect(page.locator("nav a svg")).to_have_count(5)
    go("Review")
    go("Home")
    for route, label, count in [
        ("tasks", "Tasks", "2 open tasks"),
        ("calendar", "Calendar", "2 blocks today"),
        ("para", "PARA", "4 active elements"),
    ]:
        shortcut = page.locator("#hub-" + route)
        expect(shortcut).to_contain_text(count)
        shortcut.press("Enter")
        check(label)
        go("Home")
    assert stored() == initial
    go("Tasks")
    page.click("#assistant summary")
    page.select_option("#mode", "manual")
    page.fill("#raw", "Send draft")
    go("Calendar")
    page.go_back()
    check("Tasks")
    assert page.input_value("#raw") == "Send draft"
    page.press("#raw", "Enter")
    page.fill("#action", "Send revised draft")
    page.select_option("#element", "club")
    page.fill("#duration", "20")
    page.fill("#date", "2099-08-03")
    page.fill("#start", "15:45")
    go("PARA")
    go("Home")
    go("Tasks")
    assert stored() == initial
    assert [page.input_value("#" + field) for field in
            ["action", "element", "duration", "date", "start"]] == [
        "Send revised draft", "club", "20", "2099-08-03", "15:45"]
    page.click("#review button")
    saved = stored()
    for key in ["tasks", "blocks"]:
        assert saved[key][:-1] == initial[key]
    go("Calendar")
    expect(page.locator("#calendar .agenda-event")).to_have_count(1)
    go("Home")
    go("Calendar")
    assert page.input_value("#view") == "2099-08-03"
    go("Home")
    expect(page.locator("#hub-tasks")).to_contain_text("3 open tasks")
    page.click("#hub-calendar")
    check("Calendar")
    assert page.input_value("#view") == initial["blocks"][0]["date"]
    page.reload()
    check("Calendar", False)
    go("Tasks")
    expect(page.get_by_label("Complete Send revised draft")).to_have_count(1)
    assert stored() == saved
    page.close()
    print(width, "navigation passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        exercise(browser, width)
    browser.close()
