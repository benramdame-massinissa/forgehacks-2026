import json
import os
from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    p = browser.new_page(viewport={"width": width, "height": 850}, timezone_id="America/Los_Angeles")
    p.set_default_timeout(4000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.method == "POST" else None)
    p.clock.set_fixed_time("2026-07-15T01:00:00Z")
    p.goto(os.getenv("DEMO_URL", "http://127.0.0.1:8080/"))

    def raw(key="sophia.demo.v1"):
        return p.evaluate("key => localStorage.getItem(key)", key)

    def shot(name):
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if os.getenv("DEMO_SHOTS"):
            p.screenshot(path=f"/workspace/scratch/us21-{name}-{width}.png")

    def switch(name):
        if name == "Demo":
            p.once("dialog", lambda d: d.accept())
        with p.expect_navigation():
            p.press("#switch-workspace", "Enter")
        expect(p.locator("#workspace-name")).to_have_text(name + " workspace")
        # Personal is also the static HTML label. Wait for app.js to bind the
        # controls and select Home before a second keyboard switch.
        expect(p.locator('nav a[href="#/home"]')).to_have_attribute("aria-current", "page")
        assert raw("sophia.v1") == personal

    assert raw() is None
    p.fill("#objective", "Private garden")
    p.fill("#first-action", "Plant beans")
    p.get_by_role("button", name="Confirm", exact=True).click()
    personal = json.dumps(json.loads(raw("sophia.v1")), indent=3)
    p.evaluate("s => localStorage['sophia.v1'] = s", personal)
    p.once("dialog", lambda d: d.dismiss())
    p.click("#switch-workspace")
    assert raw() is None and raw("sophia.v1") == personal
    def deny(key):
        p.evaluate("""key => {
          const write = Storage.prototype.setItem;
          Storage.prototype.setItem = function(k, v) {
            if (k === key) throw new DOMException("Full", "QuotaExceededError");
            return write.call(this, k, v);
          };
        }""", key)

    for key in ["sophia.demo.v1", "sophia.workspace"]:
        deny(key)
        p.once("dialog", lambda d: d.accept())
        p.click("#switch-workspace")
        expect(p.locator("#workspace-error")).to_contain_text("Cannot open")
        assert raw() is None and raw("sophia.v1") == personal
        p.reload()
        expect(p.locator("#workspace-name")).to_have_text("Personal workspace")
    switch("Demo")
    seed = raw()
    assert "Private garden" not in seed
    assert "2026-07-14" in seed
    expect(p.locator("#focus-history")).to_contain_text("Completed")
    shot("home")
    p.click('nav a[href="#/tasks"]')
    p.click("#replan summary")
    p.select_option("#replan-task", "questions")
    expect(p.locator("#replan-current")).to_contain_text("Unscheduled")
    assert raw() == seed
    p.click("#replan-confirm")
    edited = raw()
    assert any(b["taskId"] == "questions" for b in json.loads(edited)["blocks"])
    p.reload()
    assert raw() == edited and raw("sophia.v1") == personal
    p.click('nav a[href="#/calendar"]')
    expect(p.locator("#day")).to_contain_text("Outline the exam topics")
    shot("calendar")
    p.click('nav a[href="#/para"]')
    p.click('.open-book[data-owner="practice"]')
    p.locator("#entries button").first.click()
    expect(p.locator("#reading")).to_contain_text("3/9 = 1/3")
    shot("note")
    p.click("#leave-book")
    p.click('.open-book[data-owner="survey"]')
    p.locator("#entries button").first.click()
    expect(p.locator("#reading")).to_contain_text("bike racks")
    expect(p.locator("#revise")).to_be_hidden()
    p.click("#leave-book")
    switch("Personal")
    expect(p.locator("#home")).to_contain_text("Private garden")
    switch("Demo")
    assert raw() == edited
    p.click("#demo-options summary")
    p.once("dialog", lambda d: d.dismiss())
    p.click("#empty-demo")
    assert raw() == edited and raw("sophia.v1") == personal
    deny("sophia.demo.v1")
    p.once("dialog", lambda d: d.accept())
    p.click("#empty-demo")
    expect(p.locator("#workspace-error")).to_contain_text("Cannot reset")
    assert raw() == edited and raw("sophia.v1") == personal
    p.reload()
    p.click("#demo-options summary")
    shot("reset")
    for button in ["empty-demo", "reset-demo"]:
        if button != "empty-demo":
            p.click("#demo-options summary")
        p.once("dialog", lambda d: d.accept())
        with p.expect_navigation():
            p.click("#" + button)
        expect(p.locator("#workspace-name")).to_have_text("Demo workspace")
        expect(p.locator('nav a[href="#/home"]')).to_have_attribute("aria-current", "page")
        assert raw("sophia.v1") == personal
        if button == "empty-demo":
            assert not any(json.loads(raw())[k] for k in ["tasks", "notes", "blocks", "elements"])
            p.reload()
            switch("Personal")
            switch("Demo")
            assert json.loads(raw())["tasks"] == []
    p.reload()
    assert raw() == seed
    switch("Personal")
    assert not errors, errors
    p.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375, 768]:
        exercise(browser, width)
        print(width, "demo workspace passed")
    p = browser.new_page()
    p.set_default_timeout(4000)
    p.goto(os.getenv("DEMO_URL", "http://127.0.0.1:8080/"))
    with p.expect_navigation():
        p.click("#switch-workspace")
    expect(p.locator("#workspace-name")).to_have_text("Demo workspace")
    browser.close()
