"""Synthetic workspaces only. Exercise the real Home entry and v1 backup dialogs."""
import json
import os
from playwright.sync_api import expect, sync_playwright


def exercise(browser, width):
    p = browser.new_page(viewport=dict(width=width, height=850), timezone_id="America/New_York",
                         has_touch=width == 375)
    p.set_default_timeout(6500)
    p.clock.set_fixed_time("2028-02-29T04:55:00Z")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.resource_type in ("fetch", "xhr") else None)
    p.goto("http://127.0.0.1:8080/")
    act = p.tap if width == 375 else lambda s: p.press(s, "Enter")
    home = 'nav a[href="#/home"]'
    personal, demo = "sophia.v1", "sophia.demo.v1"
    first = "#other-goals article:first-child "
    primary = p.locator("#primary-goal h2")
    vision = "I want time to run with friends while I build a design practice."

    def raw(key=personal):
        return p.evaluate("k => localStorage.getItem(k)", key)

    def state():
        return json.loads(raw())

    def upload(data):
        p.set_input_files("#backup-file", dict(name="cycle.json", mimeType="application/json",
                                               buffer=json.dumps(data).encode()))

    def shot(stage, target="#goal-summary"):
        assert p.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('#goal-summary, #cycle-summary, #goal-dialog, #goal-summary button, #cycle-summary button, #goal-dialog button')]
            .every(b => b.scrollWidth <= b.clientWidth + 1 && (!b.matches('button') ||
              !b.offsetHeight || b.offsetHeight >= 44))"""), stage
        if folder := os.getenv("GOAL_SHOTS"):
            path = f"{folder}/US32-{width}-{stage}.png"
            if target == "#goal-summary":
                p.evaluate("window.scrollTo(0,0)")
                p.screenshot(path=path, full_page=True, clip=p.locator(target).bounding_box())
            else:
                p.locator(target).screenshot(path=path)

    initial = state()
    shot("empty", "#goal")
    p.fill("#first-vision", vision)
    p.fill("#objective", "Publish three case studies")
    act("#goal-only")
    expect(primary).to_contain_text("Publish three case studies")
    assert state()["tasks"] == initial["tasks"] and state()["blocks"] == initial["blocks"]
    assert state()["cycle"]["startDate"] == "2028-02-28"
    assert state()["goal"]["endDate"] == "2028-05-22"
    assert not p.locator("#milestones").evaluate("el => el.open")
    expect(p.locator("#vision-copy")).to_have_text(vision)
    first_id = state()["goal"]["id"]
    act("#edit-goal")
    p.fill("#goal-area", "Creative work")
    act("#goal-work summary")
    p.check('#goal-tasks input[value="lecture"]')
    act("#goal-save")
    shot("one")
    act("#goal-add")
    p.fill("#revised", "Publish three case studies")
    act("#goal-save")
    expect(p.locator("#goal-error")).to_contain_text("already exists")
    p.fill("#revised", "Run 5 km without stopping")
    p.fill("#goal-area", "Health")
    expect(p.locator("#goal-error")).to_be_empty()
    shot("goal", "#goal-dialog")
    act("#goal-work summary")
    p.fill("#goal-search", "volley")
    p.check('#goal-tasks input[value="sport"]')
    p.fill("#goal-search", "activities")
    p.check('#goal-elements input[value="club"]')
    p.fill("#goal-search", "")
    shot("editor", "#goal-dialog")
    act("#goal-save")
    second = state()["cycle"]["otherGoals"][0]
    assert second["id"] != first_id and state()["goal"]["id"] == first_id
    act(first + 'button[aria-haspopup]')
    p.fill("#revised", "Run 5 km in under 30 minutes")
    act("#goal-save")
    assert state()["cycle"]["otherGoals"][0]["id"] == second["id"]
    act("#goal-add")
    p.fill("#revised", "Host four Sunday dinners")
    p.fill("#goal-area", "Friends")
    act("#goal-save")
    act(first + ".choose-goal")
    expect(primary).to_contain_text("Run 5 km in under 30 minutes")
    act("#edit-vision")
    p.fill("#vision", vision + " Keep Sundays for friends.")
    act("#goal-save")
    saved = raw()
    p.reload()
    assert raw() == saved and state()["goal"]["id"] == second["id"]
    expect(p.locator("#vision-copy")).to_contain_text("Keep Sundays")
    for key in ["tasks", "blocks", "focus", "elements"]:
        assert state()[key] == initial[key]
    shot("cycle")
    act("#primary-links summary")
    act("#primary-links button:first-of-type")
    expect(p.locator('[data-id="sport"] .milestone-tag')).to_contain_text("Run 5 km")
    p.check('[data-id="sport"] input[type=checkbox]')
    act(home)
    expect(p.locator("#home")).to_be_visible()
    expect(p.locator("#primary-links summary")).to_contain_text("1 of 1 linked task done")
    act("#primary-links summary")
    act("#primary-links button:last-of-type")
    expect(p.locator("#para section:focus")).to_contain_text("Goal · Run 5 km")
    act('#para button[value="club"]')
    act("#archive-element")
    act(home)
    expect(p.locator("#home")).to_be_visible()
    act("#primary-links summary")
    expect(p.locator("#primary-links")).to_contain_text("Archived · Activities")
    act("#edit-goal")
    assert p.is_checked('#goal-elements input[value="club"]')
    act("#cancel-edit")
    before = raw()
    act(first + 'button[aria-label^="Archive"]')
    act("#goal-undo")
    assert raw() == before
    act(first + 'button[aria-label^="Archive"]')
    p.reload()
    expect(p.locator("#goal-undo")).to_be_hidden()
    act("#archived-goals summary")
    act("#archived-goals button")
    assert state()["goal"]["id"] == second["id"]
    assert raw() == before
    for instant, status in [("2028-03-13T04:00:00Z", "Week 3"), ("2028-05-22T04:00:00Z", "Due today"),
                            ("2028-05-23T04:00:00Z", "Cycle ended")]:
        p.clock.set_fixed_time(instant)
        p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(p.locator("#cycle")).to_contain_text(status)
        assert raw() == before

    act("#backup-open")
    with p.expect_download() as save:
        act("#backup-download")
    file = json.loads(save.value.path().read_bytes())
    assert file["data"] == state()
    bad = json.loads(json.dumps(file))
    bad["data"]["cycle"]["otherGoals"][0]["id"] = second["id"]
    upload(bad)
    expect(p.locator("#backup-error")).to_contain_text("duplicate")
    assert raw() == before
    legacy = dict(initial, goal=dict(firstTaskId="lecture", endDate="2028-05-22", objective="Study design",
                  milestones=[dict(id="m", title="First drawing", due="2028-02-29", taskIds=["lecture"],
                                   elementIds=["study"])]), onboarding="confirmed")
    upload(dict(file, data=legacy))
    expect(p.locator("#backup-rows tr").filter(has_text="Goals")).to_contain_text("3")
    act("#backup-confirm")
    act("#backup-cancel")
    assert state() == legacy
    expect(primary).to_contain_text("Study design")
    act("#backup-open")
    act("#backup-rollback")
    act("#backup-confirm")
    act("#backup-cancel")
    assert raw() == before
    act("#backup-open")
    upload(dict(file, data=legacy))
    expect(p.locator("#backup-review")).to_be_visible()
    act("#backup-confirm")
    act("#backup-cancel")
    p.reload()
    assert state() == legacy
    act("#goal-add")
    p.fill("#revised", "Read four novels")
    act("#goal-save")
    act(first + ".choose-goal")
    assert state()["cycle"]["otherGoals"][0]["milestones"] == legacy["goal"]["milestones"]
    act(first + ".choose-goal")
    act("#milestones > summary")
    expect(p.locator("#milestones")).to_contain_text("First drawing")
    assert state()["goal"]["firstTaskId"] == "lecture" and state()["goal"]["endDate"] == "2028-05-22"

    act("#goal-add")
    p.fill("#revised", "Unsaved")
    p.evaluate("""() => {
        const s = JSON.parse(localStorage['sophia.v1']);
        s.cycle.vision = 'Another tab';
        localStorage.setItem('sophia.v1', JSON.stringify(s));
    }""")
    act("#goal-save")
    expect(p.locator("#goal-error")).to_contain_text("changed")
    act("#cancel-edit")
    assert state()["cycle"]["vision"] == "Another tab"
    personal_copy = raw()
    p.once("dialog", lambda d: d.accept())
    with p.expect_navigation():
        act("#switch-workspace")
    expect(p.locator("#workspace-name")).to_have_text("Demo workspace")
    demo_before = json.loads(raw(demo))
    act("#goal-add")
    p.fill("#revised", "Walk 30 km")
    act("#goal-save")
    act("#other-goals article:last-child .choose-goal")
    expect(primary).to_have_text("Walk 30 km")
    assert raw() == personal_copy
    demo_copy = raw(demo)
    assert json.loads(demo_copy)["focus"] == demo_before["focus"]
    # A backup's source label never controls the active destination.
    act("#backup-open")
    upload(file)
    expect(p.locator("#backup-review")).to_be_visible()
    expect(p.locator("#backup-rows")).to_contain_text("Cycle vision")
    act("#backup-confirm")
    act("#backup-cancel")
    assert json.loads(raw(demo)) == file["data"] and raw() == personal_copy
    expect(primary).to_contain_text("Run 5 km")
    act("#backup-open")
    act("#backup-rollback")
    act("#backup-confirm")
    act("#backup-cancel")
    assert raw(demo) == demo_copy
    with p.expect_navigation():
        act("#switch-workspace")
    expect(primary).to_contain_text("Study design")
    assert raw() == personal_copy and raw(demo) == demo_copy
    act("#edit-vision")
    p.fill("#vision", "Keep this draft")
    p.evaluate("""() => { Storage.prototype.setItem = () => {
        throw new DOMException('Full', 'QuotaExceededError');
    }; }""")
    act("#goal-save")
    expect(p.locator("#goal-error")).to_contain_text("Cannot save")
    expect(p.locator("#vision")).to_have_value("Keep this draft")
    assert raw() == personal_copy
    assert not errors, errors
    p.close()
    print(width, "cycle, local dates, links, priority, archive, undo, backups, legacy, stale edits and isolation passed")


def scheduled(browser, width):
    context = browser.new_context(viewport=dict(width=width, height=812), timezone_id="Pacific/Auckland")
    context.set_default_timeout(6500)
    context.clock.set_fixed_time("2028-09-10T12:15:00Z")
    p = context.new_page()
    p.goto("http://127.0.0.1:8080/")

    def read():
        return p.evaluate("JSON.parse(localStorage['sophia.v1'])")

    before = read()
    p.fill("#objective", "Pass three exams")
    p.fill("#first-area", "Study")
    p.fill("#first-vision", "Study by day and have evenings free.")
    p.fill("#first-action", "Find practice papers")
    p.fill("#first-date", "2028-12-05")
    confirm = p.get_by_role("button", name="Confirm", exact=True)
    confirm.click()
    expect(p.locator("#goal-message")).to_contain_text("12-week")
    assert read() == before
    p.fill("#first-date", "2028-12-04")
    confirm.click()
    saved = read()
    assert saved["cycle"]["startDate"] == "2028-09-11" and saved["cycle"]["endDate"] == "2028-12-04"
    assert saved["goal"]["area"] == "Study" and saved["goal"]["firstTaskId"] == saved["tasks"][-1]["id"]
    p.click("#goal-add")
    p.fill("#revised", "Host four dinners")
    p.click("#goal-save")

    other = context.new_page()
    other.goto("http://127.0.0.1:8080/")
    p.click("#edit-goal")
    p.fill("#revised", "Obsolete")
    other.click(".choose-goal")
    expect(p.locator("#goal-save")).to_be_disabled()
    expect(p.locator("#revised")).to_have_value("Obsolete")
    p.click("#cancel-edit")
    assert read()["goal"]["objective"] == "Host four dinners"
    assert read()["tasks"] == saved["tasks"] and read()["blocks"] == saved["blocks"]
    p.click(".choose-goal")
    assert read()["goal"] == saved["goal"]
    context.close()
    print(width, "Auckland deadline, scheduled first action and two-tab priority conflict passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 768, 375]:
        exercise(browser, width)
        scheduled(browser, width)
    browser.close()
