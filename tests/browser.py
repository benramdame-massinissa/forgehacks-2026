from playwright.sync_api import sync_playwright

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        page = browser.new_page(viewport={"width": width, "height": 850})
        page.goto("http://127.0.0.1:8080")
        page.locator("nav").get_by_role("link", name="Todo").click()
        page.get_by_role("heading", name="Tasks", exact=True).wait_for()
        page.click("#assistant summary")
        page.fill("#raw", "Prepare class report 30 min")
        page.click("#capture button")
        page.wait_for_selector("#review")
        assert page.locator("#todo .row").count() == 2
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.fill("#action", "Draft portfolio")
        page.select_option("#element", "studio")
        page.fill("#duration", "20")
        page.fill("#date", page.input_value("#view"))
        page.fill("#start", "09:15")
        page.click("#review button")
        page.wait_for_selector("#message:not(:empty)")
        assert page.locator("#todo .row").count() == 2
        page.fill("#start", "11:00")
        page.click("#review button")
        page.locator("nav").get_by_role("link", name="Calendar").click()
        page.get_by_role("heading", name="Calendar", exact=True).wait_for()
        page.locator("#calendar").get_by_text("Draft portfolio", exact=True).click()
        page.fill("#task-start", "12:30")
        page.click("#save-task")
        page.locator("nav").get_by_role("link", name="Todo").click()
        page.get_by_role("heading", name="Tasks", exact=True).wait_for()
        page.get_by_label("Complete Draft portfolio").check()
        page.reload()
        page.wait_for_selector("#todo .row")
        page.locator("nav").get_by_role("link", name="Todo").click()
        page.get_by_role("heading", name="Tasks", exact=True).wait_for()
        assert page.get_by_label("Complete Draft portfolio").is_checked()
        page.locator("nav").get_by_role("link", name="Calendar").click()
        page.get_by_role("heading", name="Calendar", exact=True).wait_for()
        assert "12:30" in page.inner_text("#calendar")
        assert "12:50" in page.inner_text("#calendar")
        page.locator("nav").get_by_role("link", name="Todo").click()
        page.get_by_role("heading", name="Tasks", exact=True).wait_for()
        page.click("#todo summary")
        assert "12:30" in page.inner_text("#todo")
        assert "Prepare class report" not in page.inner_text("body")
        assert page.evaluate("""async () => {
            const { progress } = await import("/domain.js");
            return progress(JSON.parse(localStorage.getItem("sophia.v1")), "studio");
        }""") == [1, 1]
        assert page.locator("#todo .row").count() == 3
        assert page.locator("#calendar .agenda-event").count() == 3
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(width, "passed")
        page.close()
    browser.close()
