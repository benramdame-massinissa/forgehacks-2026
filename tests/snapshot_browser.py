from playwright.sync_api import sync_playwright


def exercise(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 850}, timezone_id="UTC")
    page.clock.set_fixed_time("2026-07-01T18:00:00Z")
    page.goto("http://127.0.0.1:8080")
    section = page.locator('section[aria-labelledby="snapshot"]')
    counts = ["Projects · 1", "Areas · 2", "Resources · 1", "Archives · 1"]

    def check_snapshot():
        page.wait_for_selector("#para article")
        assert section.locator("h3").all_text_contents() == counts
        assert section.locator("button,input,select,a,textarea,form").count() == 0
        assert "No linked tasks" in section.locator("article").last.inner_text()
        assert section.locator("article").last.locator("progress").count() == 0
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    check_snapshot()
    assert "No upcoming action" in page.inner_text("#next")
    page.select_option("#mode", "offline")
    page.fill("#raw", "Draft plan 20 min")
    page.press("#raw", "Enter")
    page.wait_for_selector("#review")
    assert page.locator("#element option").count() == 6
    page.fill("#start", "18:30")
    page.click("#review button")
    check_snapshot()
    assert "0 / 1" in page.inner_text("#para")
    page.reload()
    check_snapshot()
    assert "Draft plan" in page.inner_text("#next")
    assert "18:30" in page.inner_text("#next")
    assert page.locator("#todo .row").count() == page.locator("#calendar .row").count() == 3
    page.get_by_label("Complete Draft plan").check()
    assert "No upcoming action" in page.inner_text("#next")
    assert "1 / 1" in page.inner_text("#para")
    # Simulate an empty archive in this page only. The shipped catalog has one item.
    page.evaluate("""async () => {
        const { elements } = await import("/domain.js");
        elements.splice(elements.findIndex(e => e.id === "past"), 1);
        document.getElementById("view").dispatchEvent(new Event("change"));
    }""")
    archive = section.locator("article").last.inner_text()
    assert "Archives · 0" in archive and "No items yet" in archive and "%" not in archive
    page.close()
    print(width, "snapshot passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        exercise(browser, width)
    browser.close()
