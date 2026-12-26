"""US-34 via the real entry point, in fresh synthetic Chromium contexts."""
import json
import os
from playwright.sync_api import expect, sync_playwright
from legacy_demo import seed_legacy_demo


def exercise(browser, width, zone, instant, study_day):
    context = browser.new_context(viewport=dict(width=width, height=850), timezone_id=zone,
                                  has_touch=width == 375)
    context.set_default_timeout(6500)
    context.clock.set_fixed_time(instant)
    p = context.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.resource_type in ("fetch", "xhr") else None)
    p.goto("http://127.0.0.1:8080/")
    act = p.tap if width == 375 else lambda s: p.press(s, "Enter")
    exam = "Get 16/20 on the Probability and Statistics exam"
    cards = "Solve two conditional probability cards"

    def raw(key="sophia.demo.v1"):
        return p.evaluate("k => localStorage.getItem(k)", key)

    def shot(stage):
        assert p.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('.today, .today button, dialog[open], #plan-days button, #reading')]
              .every(b => b.scrollWidth <= b.clientWidth + 1)"""), stage
        if folder := os.getenv("STUDENT_SHOTS"):
            p.screenshot(path=f"{folder}/US34-{width}-{stage}.png")

    def home():
        act('nav a[href="#/home"]')
        expect(p.locator("#home h1")).to_be_focused()
        expect(p.locator("#primary-goal h2")).to_have_text(exam)

    def switch():
        with p.expect_navigation():
            act("#switch-workspace")
        expect(p.locator("#workspace-name")).to_have_text("Demo workspace")

    def download():
        act("#backup-open")
        with p.expect_download() as save:
            act("#backup-download")
        data = save.value.path().read_bytes()
        act("#backup-cancel")
        return data

    personal = raw("sophia.v1")
    legacy = seed_legacy_demo(p)
    switch()
    expect(p.locator("#primary-goal h2")).to_contain_text("campus sound map")
    assert raw() == legacy
    old_file = download()
    assert json.loads(old_file)["data"] == json.loads(legacy)
    act("#demo-options summary")
    p.once("dialog", lambda d: d.dismiss())
    act("#reset-demo")
    assert raw() == legacy
    p.once("dialog", lambda d: d.accept())
    with p.expect_navigation():
        act("#reset-demo")
    expect(p.locator("#primary-goal h2")).to_have_text(exam)
    seed = raw()
    state = json.loads(seed)
    expect(p.locator("#other-goals h3")).to_have_count(3)
    expect(p.locator("#vision-copy")).to_contain_text("bike")
    expect(p.locator("#next")).to_contain_text(cards)
    expect(p.locator("#then")).to_contain_text("Then · Check both answers")
    p.evaluate("window.scrollTo(0,0)")
    shot("home")
    assert json.loads(download())["data"] == state
    p.evaluate("""() => {
        window.writes = [];
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(k, v) { writes.push(k); return save.call(this, k, v); };
    }""")
    act("#see-plan")
    expect(p.locator("#plan-objective")).to_have_text(exam)
    p.select_option("#plan-jump", study_day)
    expect(p.locator("#plan-days")).to_contain_text(cards)
    expect(p.locator("#plan-days")).not_to_contain_text("easy loop")
    expect(p.locator("#plan-unscheduled button")).to_contain_text("office hours")
    shot("plan")
    act('#plan-days button:has-text("Solve two conditional")')
    expect(p.locator('#calendar [data-block-task="cards"]')).to_be_focused()
    assert p.input_value("#view") == study_day
    home()
    act("#see-plan")
    act("#plan-unscheduled button")
    expect(p.locator('[data-id="questions"] .task-edit')).to_be_focused()
    home()
    act("#see-plan")
    act('#plan-elements button:has-text("Practice questions")')
    act('.open-book[data-owner="practice"]')
    act("#entries button")
    expect(p.locator("#reading")).to_contain_text("4/8 = 50%")
    shot("cards")
    act("#leave-book")
    home()
    act("#reminder-open")
    expect(p.locator("#reminder-rows")).to_contain_text("Upcoming · 2")
    act("#reminder-close")
    assert raw() == seed and not p.evaluate("writes")
    act("#next-focus button")
    expect(p.locator("#focus-title")).to_contain_text(cards)
    assert json.loads(raw())["focus"]["active"]["taskId"] == "cards"
    act('[data-outcome="completed"]')
    expect(p.locator("#focus-history")).to_contain_text(cards)
    expect(p.locator("#next")).to_contain_text("Check both answers")
    act("#see-plan")
    p.select_option("#plan-jump", study_day)
    expect(p.locator("#plan-days")).to_contain_text("Done · " + cards)
    act("#plan-close")
    edited = raw()
    assert json.loads(edited)["blocks"] == state["blocks"]
    context.clock.set_fixed_time("2029-01-03T15:00:00Z")
    p.reload()
    assert raw() == edited
    act("#backup-open")
    p.set_input_files("#backup-file", dict(name="old.json", mimeType="application/json", buffer=old_file))
    expect(p.locator("#backup-confirm")).to_have_text("Replace Demo")
    act("#backup-confirm")
    act("#backup-cancel")
    assert raw() == legacy and json.loads(download())["data"] == json.loads(legacy)
    act("#backup-open")
    act("#backup-rollback")
    act("#backup-confirm")
    act("#backup-cancel")
    assert raw() == edited and raw("sophia.v1") == personal
    assert not errors, errors
    context.close()
    print(width, zone, "student demo, plan, notes, focus, legacy restore and isolation passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    exercise(browser, 1280, "America/New_York", "2028-03-12T13:00:00Z", "2028-03-12")
    exercise(browser, 768, "Pacific/Auckland", "2028-02-28T11:01:00Z", "2028-02-29")
    exercise(browser, 375, "Asia/Kathmandu", "2028-12-31T18:14:00Z", "2029-01-01")
    browser.close()
