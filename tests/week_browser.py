from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 850},
                            timezone_id="America/New_York")
    page.set_default_timeout(5000)
    page.goto("http://127.0.0.1:8080/#/calendar")
    view = page.locator("#view")
    days = page.locator("#week button")
    today = page.locator('#week [aria-current="date"]')
    selected = page.locator('#week [aria-pressed="true"]')
    time = page.locator("#task-start")
    event = page.locator("#calendar .agenda-event").first

    def stored():
        return page.evaluate("localStorage['sophia.v1']")

    initial = stored()
    date = view.input_value()
    expect(days).to_have_count(7)
    assert "Today" in today.get_attribute("aria-label")
    expect(event).to_contain_text("09:00–10:00")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    empty = page.locator('#week [aria-label*="No blocks"]').first
    empty.click()
    assert view.input_value() != date
    expect(today).to_have_attribute("aria-pressed", "false")
    expect(page.locator("#calendar")).to_have_text("No blocks scheduled.")
    today.press("Enter")
    expect(selected).to_be_focused()
    expect(view).to_have_value(date)
    event.click()
    expect(time).to_have_value("09:00")
    page.keyboard.press("Escape")
    view.fill("2026-03-08")
    assert "Monday, March 2," in days.first.get_attribute("aria-label")
    assert "Sunday, March 8," in selected.get_attribute("aria-label")
    page.click("#next-week")
    expect(view).to_have_value("2026-03-15")
    page.click("#previous-week")
    expect(view).to_have_value("2026-03-08")
    assert stored() == initial
    page.reload()
    assert stored() == initial
    event.click()
    time.fill("10:30")
    page.click("#save-task")
    expect(event).to_contain_text("10:30–11:30")
    page.locator("nav").get_by_role("link", name="Todo").click()
    page.get_by_label("Complete Attend design class").check()
    page.locator("nav").get_by_role("link", name="Calendar").click()
    page.reload()
    event.click()
    expect(time).to_have_value("10:30")
    page.keyboard.press("Escape")
    expect(event).to_contain_text("Done")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.close()
    print(width, "week passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        exercise(browser, width)
    browser.close()
