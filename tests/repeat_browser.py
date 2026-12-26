import os
from legacy_demo import seed_legacy_demo
from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    p = browser.new_page(viewport=dict(width=width, height=920), has_touch=True,
                         timezone_id="America/New_York")
    p.set_default_timeout(3500)
    p.clock.set_fixed_time("2026-07-14T12:00:00Z")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto("http://127.0.0.1:8080/#/tasks")

    def personal_state():
        return p.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def write_personal(s):
        p.evaluate("s=>localStorage['sophia.v1']=JSON.stringify(s)", s)

    initial = personal_state()
    del initial['focus']
    initial['legacy'] = {"feedback": "sample"}
    write_personal(initial)
    p.reload()
    p.click('[data-id="lecture"] .task-edit')
    p.select_option('#repeat', 'daily')
    p.check('#repeat-plan')
    p.click('#save-task')
    baseline = personal_state()
    assert baseline['legacy'] == initial['legacy']
    p.evaluate("""() => {
        window.writes = 0;
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(...args) {
            window.writes++;
            return save.apply(this, args);
        };
    }""")
    p.click('[data-id="lecture"] input')
    assert p.evaluate("writes") == 1
    done = personal_state()
    assert len(done['tasks']) == 3
    p.click('[data-id="lecture"] input', force=True)
    assert personal_state() == done
    p.click('#todo [data-group=Upcoming] .start-task')
    p.wait_for_selector('#focus-panel')
    active = personal_state()
    p.click('#series-undo')
    assert personal_state() == active and active['focus']['active']['taskId'] == done['tasks'][-1]['id']
    write_personal(baseline)
    p.evaluate("location.hash='/tasks'")
    p.reload()
    p.click('[data-id="lecture"] input')
    changed = personal_state()
    changed['blocks'][-1]['start'] = 675
    write_personal(changed)
    p.click('#series-undo')
    assert personal_state() == changed
    write_personal(baseline)
    p.reload()
    p.click('[data-id="lecture"] .task-edit')
    baseline['tasks'][0]['duration'] = 35
    write_personal(baseline)
    p.click('#stop-repeat')
    assert personal_state() == baseline
    assert p.evaluate("localStorage['sophia.demo.v1']===undefined")
    p.reload()
    personal = p.evaluate("localStorage['sophia.v1']")
    p.once("dialog", lambda d: d.accept())
    seed_legacy_demo(p)
    with p.expect_navigation():
        p.press("#switch-workspace", "Enter")
    p.evaluate("location.hash='/tasks'")
    p.wait_for_selector("#add-task")

    def read():
        return p.evaluate("JSON.parse(localStorage['sophia.demo.v1'])")

    def seed(state, reload=True):
        p.evaluate("s => localStorage['sophia.demo.v1']=JSON.stringify(s)", state)
        if reload:
            p.reload()

    def shot(stage):
        assert p.evaluate("""document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('dialog[open]')].every(d => d.scrollWidth <= d.clientWidth)""")
        if os.getenv("REPEAT_SHOTS"):
            if stage != "before":
                p.locator("#series-result").evaluate("e => e.scrollIntoView()")
            p.screenshot(path=f"/workspace/scratch/US24-{width}-{stage}.png")

    def complete():
        check = p.get_by_label("Complete Review sound levels").first
        if width == 375:
            check.tap()
        else:
            check.press("Space")

    p.keyboard.press("Alt+n")
    p.fill("#task-title", "Review sound levels")
    p.fill("#task-start", "11:00")
    p.select_option("#repeat", "weekly")
    tue = p.locator('#weekdays input[value="2"]')
    assert tue.is_checked()
    tue.press("Space")
    initial = read()
    p.click("#save-task")
    expect(p.locator("#task-error")).to_contain_text("weekly")
    assert read() == initial
    p.check('#weekdays input[value="3"]')
    p.check('#weekdays input[value="5"]')
    p.check("#repeat-plan")
    p.fill("#repeat-end", "2026-07-17")
    p.locator("#save-task").scroll_into_view_if_needed()
    shot("before")
    p.click("#save-task")
    baseline = read()
    assert len(baseline["tasks"]) == 9
    p.fill("#task-search", "Review sound levels")
    complete()
    result = read()
    assert len(result["tasks"]) == 10
    assert result["blocks"][-1]["date"] == "2026-07-15"
    assert result["blocks"][-1]["start"] == 660
    p.evaluate("window.scrollTo(0,0)")
    shot("after")
    # Mouse clicks do not reset Chromium's touch tap count. Keep the
    # intervening actions on touch so the next completion is a fresh tap.
    activate = p.tap if width == 375 else p.click
    activate("#series-dismiss")
    activate("#show-undo")
    activate("#series-undo")
    assert read() == baseline
    complete()
    stale = read()
    stale["tasks"][-1]["action"] = "Updated elsewhere"
    seed(stale, False)
    p.click("#series-undo")
    assert read() == stale
    expect(p.locator("#series-message")).to_contain_text("changed")
    seed(baseline)
    complete()
    p.reload()
    expect(p.locator("#series-undo")).to_be_hidden()
    p.fill("#task-search", "Review sound levels")
    expect(p.locator("#todo details input")).to_be_disabled()
    complete()
    assert read()["tasks"][-1]["deadline"] == "2026-07-17"
    # Close the receipt to start a separate tap gesture on the next occurrence.
    if width == 375:
        activate("#series-dismiss")
    complete()
    assert len(read()["tasks"]) == 11 and read()["tasks"][-1]["done"]

    seed(baseline)
    p.fill("#task-search", "Review sound levels")
    p.click("#todo .task-edit")
    p.select_option("#repeat", "daily")
    p.fill("#task-start", "14:30")
    # Today's 14:00 block ends at 14:30. Tomorrow's extends to 15:00.
    p.click("#save-task")
    daily = read()
    complete()
    assert read()["blocks"] == daily["blocks"]
    expect(p.locator("#todo")).to_contain_text("Calendar conflict")
    p.evaluate("window.scrollTo(0,0)")
    shot("conflict")
    p.click("#todo .task-edit")
    p.check("#plan-now")
    p.fill("#task-date", "2026-07-15")
    p.fill("#task-start", "15:00")
    p.click("#save-task")
    assert read()["blocks"][-1]["start"] == 900
    p.click("#todo .task-edit")
    p.click("#stop-repeat")
    assert "repeat" not in read()["tasks"][-1]
    assert read()["tasks"][:-1] == daily["tasks"][:-1] + [dict(daily["tasks"][-1], done=True)]

    seed(baseline)
    for outcome in ["deferred", "completed"]:
        p.fill("#task-search", "Review sound levels")
        p.click("#todo .start-task")
        p.click(f'[data-outcome="{outcome}"]')
        assert len(read()["tasks"]) == (9 if outcome == "deferred" else 10)
        p.evaluate("location.hash='/tasks'")
    p.click("#series-undo")
    assert read()["tasks"] == baseline["tasks"] and len(read()["focus"]["sessions"]) == 3
    assert p.evaluate("localStorage['sophia.v1']") == personal
    daily["blocks"].append(dict(daily["blocks"][-1], start=960))
    seed(daily)
    p.fill("#task-search", "Review sound levels")
    complete()
    assert read()["blocks"] == daily["blocks"]
    expect(p.locator("#todo")).to_contain_text("Need one linked block")
    daily["blocks"].pop()
    daily["blocks"][-1]["start"] = 660
    for anchor, expected in [("2024-02-28", "2024-02-29"), ("2026-12-31", "2027-01-01"),
                             ("2027-03-13", "2027-03-14"), ("2026-10-31", "2026-11-01")]:
        daily["tasks"][-1]["deadline"] = daily["blocks"][-1]["date"] = anchor
        daily["tasks"][-1]["repeat"]["until"] = expected
        seed(daily)
        p.fill("#task-search", "Review sound levels")
        p.locator("#todo input").first.dblclick()
        saved = read()
        assert len(saved["tasks"]) == 10 and saved["tasks"][-1]["deadline"] == expected
        assert not saved["tasks"][-1]["done"]
        if anchor < "2026-07-14":
            assert saved["blocks"] == daily["blocks"]
        else:
            assert saved["blocks"][-1]["date"] == expected and saved["blocks"][-1]["start"] == 660
    assert not errors, errors
    p.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [375, 768, 1280]:
        exercise(browser, width)
        print(width, "recurrence passed")
    browser.close()
