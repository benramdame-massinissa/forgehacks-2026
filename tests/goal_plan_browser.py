"""US-33 through the local entry point. Separate synthetic storage at each width."""
import json
import os
from playwright.sync_api import expect, sync_playwright

url = "http://127.0.0.1:8080/"
exam = "Get 16/20 on the Probability and Statistics exam"
alternate = "Run 5 km in under 30 minutes"


def exercise(browser, width):
    context = browser.new_context(viewport=dict(width=width, height=850), timezone_id="America/New_York",
                                  has_touch=width == 375)
    context.set_default_timeout(6500)
    context.clock.set_fixed_time("2028-03-12T11:00:00Z")
    p = context.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.resource_type in ("fetch", "xhr") else None)
    p.goto(url)
    act = p.tap if width == 375 else lambda s: p.press(s, "Enter")
    dialog = p.locator("#goal-plan")

    def raw(key="sophia.v1"):
        return p.evaluate("k => localStorage.getItem(k)", key)

    def home():
        act('nav a[href="#/home"]')
        expect(p.locator("#home h1")).to_be_focused()

    def fits(stage):
        assert p.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('.today, .today button, #goal-plan, #goal-plan button, #plan-jump')]
            .every(b => b.scrollWidth <= b.clientWidth + 1 &&
              (!b.matches('button,select') || !b.offsetHeight || b.offsetHeight >= 44))"""), stage
        if folder := os.getenv("GOAL_PLAN_SHOTS"):
            p.screenshot(path=f"{folder}/US33-{width}-{stage}.png")

    def open_plan(title=exam):
        expect(p.locator("#primary-goal h2")).to_have_text(title)
        act("#see-plan")
        expect(dialog).to_be_visible()
        expect(p.locator("#plan-objective")).to_have_text(title)
        expect(p.locator("#plan-close")).to_be_focused()

    expect(p.locator("#see-plan")).to_be_hidden()
    assert p.locator(".destinations strong").all_text_contents() == ["Calendar", "Todo", "P.A.R.A"]
    act("#choose-outcome")
    expect(p.locator("#objective")).to_be_focused()
    p.fill("#objective", exam)
    act("#goal-only")
    open_plan()
    expect(p.locator("#plan-empty")).to_contain_text("No tasks linked")
    p.keyboard.press("Escape")
    expect(p.locator("#see-plan")).to_be_focused()

    data = json.loads(raw())

    def task(id, action, **extra):
        data["tasks"].append(dict(id=id, action=action, elementId="study", duration=30, done=False, **extra))

    task("practice", "Solve a timed paper")
    task("cards", "Prepare flashcards", deadline="2028-03-13")
    task("unrelated", "Unlinked work in Classes")
    task("family", "Practice sets")
    task("child", "Review errors", parentId="family")
    data["blocks"].extend([
        dict(taskId="practice", date="2028-03-13", start=610),
        dict(taskId="unrelated", date="2028-03-12", start=720),
        dict(taskId="child", date="2028-03-08", start=620)])
    p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", data)
    p.reload()
    open_plan()
    act("#plan-edit")
    expect(p.locator("#goal-search")).to_be_focused()
    p.check('#goal-tasks [value="cards"]')
    act("#goal-save")
    open_plan()
    expect(p.locator("#plan-empty")).to_contain_text("No sessions scheduled")
    expect(p.locator("#plan-unscheduled")).to_contain_text("Due 13 Mar 2028")
    act("#plan-edit")
    for task_id in ["lecture", "practice", "child"]:
        p.check(f'#goal-tasks [value="{task_id}"]')
    p.check('#goal-elements [value="study"]')
    act("#goal-save")
    act("#goal-add")
    p.fill("#revised", alternate)
    act("#goal-work summary")
    p.check('#goal-tasks [value="sport"]')
    act("#goal-save")
    act(".choose-goal")
    expect(p.locator("#primary-goal h2")).to_have_text(alternate)
    open_plan(alternate)
    expect(p.locator("#plan-days button")).to_have_count(1)
    expect(dialog).to_contain_text("volleyball")
    expect(dialog).not_to_contain_text("flashcards")
    act("#plan-close")
    act(".choose-goal")
    expect(p.locator("#primary-goal h2")).to_have_text(exam)
    saved = raw()
    state = json.loads(saved)
    for k in ("tasks", "blocks", "focus", "elements"):
        assert data[k] == state[k]
    p.reload()
    p.evaluate("""() => {
        window.writes = 0;
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(...args) { window.writes++; return save.apply(this, args); };
    }""")
    fits("home")
    open_plan()
    expect(p.locator("#plan-days time")).to_have_count(7)
    expect(p.locator("#plan-days time[aria-current]")).to_have_attribute("datetime", "2028-03-12")
    expect(p.locator("#plan-days button")).to_have_count(2)
    expect(dialog).to_contain_text("10:20–10:50")
    expect(dialog).not_to_contain_text("volleyball")
    expect(dialog).not_to_contain_text("Unlinked")
    expect(p.locator("#plan-unscheduled button")).to_have_count(1)
    fits("plan")
    act("#plan-next")
    expect(p.locator("#plan-days button")).to_contain_text("Solve a timed paper")
    act("#plan-next")
    expect(p.locator("#plan-empty")).to_contain_text("No linked sessions this week")
    act("#plan-prev")
    act("#plan-today")
    p.select_option("#plan-jump", "2028-03-13")
    expect(p.locator("#plan-days button")).to_be_focused()
    act("#plan-days button")
    expect(p.locator('#calendar [data-block-task="practice"]')).to_be_focused()
    assert p.input_value("#view") == "2028-03-13"
    home()
    open_plan()
    act("#plan-unscheduled button")
    expect(p.locator('[data-id="cards"] .task-edit')).to_be_focused()
    home()
    open_plan()
    act("#plan-elements button")
    expect(p.locator("#para section:focus")).to_contain_text("Classes")
    home()
    open_plan()
    context.clock.set_fixed_time("2028-03-13T04:00:00Z")
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    expect(p.locator("#plan-days time[aria-current]")).to_have_attribute("datetime", "2028-03-13")
    expect(p.locator("#plan-days button")).to_contain_text("10:10–10:40")
    assert raw() == saved and p.evaluate("writes") == 0

    # A same-document change models a click ahead of a queued storage event.
    state["tasks"][0]["done"] = True
    state["tasks"][-2]["familyArchived"] = True
    state["elements"][1]["archived"] = True
    state["blocks"][-3]["start"] = 660
    p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", state)
    act("#plan-days button")
    expect(p.locator("#plan-notice")).to_contain_text("changed")
    expect(p.locator("#plan-days button")).to_contain_text("11:00–11:30")
    act("#plan-prev")
    expect(p.locator("#plan-days")).to_contain_text("Done · Attend design class")
    expect(p.locator("#plan-days")).to_contain_text("Review errors · Practice sets · Archived")
    expect(p.locator("#plan-elements")).to_contain_text("Archived")
    assert p.evaluate("writes") == 0
    other = context.new_page()
    other.goto(url)
    other.click(".choose-goal")
    expect(p.locator("#plan-objective")).to_have_text(alternate)
    expect(p.locator("#plan-days button")).to_contain_text("volleyball")
    other.close()
    act("#plan-close")
    act("#edit-goal")
    p.fill("#revised", "Run 5 km in 25 minutes")
    act("#goal-save")
    open_plan("Run 5 km in 25 minutes")
    act("#plan-close")
    saved = raw()
    act("#backup-open")
    with p.expect_download() as save:
        act("#backup-download")
    backup = save.value.path().read_bytes()
    assert json.loads(backup)["data"] == json.loads(saved)
    act("#backup-cancel")
    p.once("dialog", lambda d: d.accept())
    with p.expect_navigation():
        act("#switch-workspace")
    expect(p.locator("#workspace-name")).to_have_text("Demo workspace")
    demo = raw("sophia.demo.v1")
    open_plan(json.loads(demo)["goal"]["objective"])
    expect(p.locator("#plan-days button")).to_have_count(4)
    expect(dialog).to_contain_text("Solve two conditional probability cards")
    expect(dialog).not_to_contain_text("Run the easy loop")
    act("#plan-next")
    act("#plan-close")
    act("#backup-open")
    p.set_input_files("#backup-file", dict(name="planner.json", mimeType="application/json", buffer=backup))
    expect(p.locator("#backup-review")).to_be_visible()
    act("#backup-confirm")
    act("#backup-cancel")
    open_plan("Run 5 km in 25 minutes")
    expect(p.locator("#plan-days button")).to_contain_text("volleyball")
    assert raw() == saved and json.loads(raw("sophia.demo.v1")) == json.loads(saved)
    act("#plan-close")
    act("#backup-open")
    act("#backup-rollback")
    act("#backup-confirm")
    act("#backup-cancel")
    open_plan(json.loads(demo)["goal"]["objective"])
    expect(p.locator("#plan-days")).to_contain_text("Solve two conditional probability cards")
    act("#plan-close")
    with p.expect_navigation():
        act("#switch-workspace")
    expect(p.locator("#workspace-name")).to_have_text("Personal workspace")
    open_plan("Run 5 km in 25 minutes")
    assert raw() == saved and raw("sophia.demo.v1") == demo
    act("#plan-close")
    act("#edit-goal")
    p.uncheck('#goal-tasks [value="sport"]')
    p.check('#goal-tasks [value="practice"]')
    act("#goal-save")
    open_plan("Run 5 km in 25 minutes")
    expect(p.locator("#plan-days button")).to_have_count(1)
    expect(p.locator("#plan-days button")).to_contain_text("Solve a timed paper")
    assert json.loads(raw())["blocks"] == json.loads(saved)["blocks"]
    assert raw("sophia.demo.v1") == demo
    assert not errors, errors
    context.close()
    print(width, "Home, weekly goal plan, direct links, rollover, stale state, backup and isolation passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 768, 375]:
        exercise(browser, width)
    browser.close()
