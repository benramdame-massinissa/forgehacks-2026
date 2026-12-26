"""US-35 at the normal local entry point. Use only disposable browser storage."""
import json
import os
from time import perf_counter
from playwright.sync_api import expect, sync_playwright


def exercise(browser, width, zone, instant, date):
    touch = width == 375
    ctx = browser.new_context(viewport=dict(width=width, height=850), timezone_id=zone, has_touch=touch)
    ctx.clock.set_fixed_time(instant)
    ctx.set_default_timeout(6500)
    p = ctx.new_page()
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.resource_type in ("fetch", "xhr") else None)
    p.goto("http://127.0.0.1:8080/")
    body = p.locator("#ritual-body")
    alert = p.locator("#ritual-alert")

    def act(s):
        target = p.locator(s) if isinstance(s, str) else s
        target.tap() if touch else target.press("Enter")

    def click(text):
        act(body.get_by_role("button", name=text, exact=True))

    def go(name):
        act(f'nav a[href="#/{name}"]')
        expect(p.locator("nav [aria-current]")).to_have_attribute("href", "#/" + name)

    def shot(name):
        assert p.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('#ritual-body button:not(.ritual-tile), .ritual-tile > *, .ritual-line, .ritual-step')]
              .every(b => b.scrollWidth <= b.clientWidth + 1)"""), name
        if folder := os.getenv("RITUAL_SHOTS"):
            p.screenshot(path=f"{folder}/US35-{width}-{name}.png")

    def begin(kind):
        act(".ritual-tile." + kind)
        expect(body.locator("progress")).to_be_visible()

    def raw(key="sophia.demo.v1"):
        return p.evaluate("k => localStorage.getItem(k)", key)

    def data():
        return json.loads(raw())

    def row(title):
        return body.locator(".ritual-line").filter(has_text=title).first

    def choose(title, label):
        act(body.locator(".ritual-line").filter(has_text=title).locator("button").filter(has_text=label).first)

    def pause(kind):
        old = raw()
        click("Pause & save draft")
        expect(body).to_contain_text("Resume")
        p.reload()
        begin(kind)
        assert raw() == old

    def download():
        act("#backup-open")
        with p.expect_download() as save:
            act("#backup-download")
        file = save.value.path().read_bytes()
        act("#backup-cancel")
        return file

    personal = raw("sophia.v1")
    with p.expect_event("load"):
        act("#switch-workspace")
    expect(p.locator("#workspace-name")).to_have_text("Demo workspace")
    seed = raw()
    original = data()
    initial_file = download()
    go("review")
    expect(p.locator("#rituals h1")).to_be_focused()
    expect(body).to_contain_text(date)
    shot("hub")
    assert seed == raw()
    # Automated jury path from the loaded hub until the dated result, no artificial wait.
    start = perf_counter()
    begin("week")
    expect(body).to_contain_text("No capture waiting")
    click("Continue")
    choose("library tour", "Follow up")
    click("Continue")
    choose("probability trees", "Prepare")
    click("Continue")
    expect(body).to_contain_text("Library printing")
    body.locator("select").select_option("stats")
    click("Continue")
    row("office hours").locator("select").select_option("defer")
    due = row("office hours").locator("input").input_value()
    click("Preview")
    expect(body).to_contain_text("File in Projects / Probability")
    assert raw() == seed
    click("Confirm & save")
    expect(body).to_contain_text("That’s a wrap")
    elapsed = perf_counter() - start
    print(width, "automated weekly path (seconds)", round(elapsed, 2), flush=True)
    shot("weekly")
    weekly = data()
    assert weekly["reviews"][0]["date"] == date and len(weekly["reviews"][0]["items"]) == 4
    assert next(t for t in weekly["tasks"] if t["id"] == "questions")["deadline"] == due
    assert next(n for n in weekly["notes"] if n["id"] == "capture")["elementId"] == "stats"
    for field in ["focus", "blocks", "reminders", "tags", "goal"]:
        assert weekly[field] == original[field]
    click("Undo review")
    assert raw() == seed

    act("#quick-capture")
    p.fill("#raw", "Unsubmitted draft about the library")
    go("review")
    begin("week")
    expect(body).to_contain_text("Unsubmitted draft")
    p.once("dialog", lambda d: d.dismiss())
    click("Discard capture")
    assert p.input_value("#raw")
    p.once("dialog", lambda d: d.accept())
    click("Discard capture")
    assert not p.input_value("#raw")
    for _ in range(3):
        click("Skip step")
    body.locator("select").select_option("stats")
    click("Next card")
    pause("week")
    expect(body).to_contain_text("Card 2 of 2")
    click("Previous card")
    expect(body.locator("select")).to_have_value("stats")
    shot("filing")
    click("Continue")
    row("office hours").locator("select").select_option("date")
    row("price ceilings").locator("select").select_option("keep")
    click("Preview")
    assert raw() == seed
    # Another writer wins after preview. Neither the file nor the deadline may change.
    changed = dict(original, notes=[dict(n, title=n["title"] + " revised") for n in original["notes"]])
    p.evaluate("s => localStorage['sophia.demo.v1'] = JSON.stringify(s)", changed)
    click("Confirm & save")
    expect(alert).to_contain_text("changed")
    assert data() == changed
    p.once("dialog", lambda d: d.accept())
    click("Discard")
    p.evaluate("s => localStorage['sophia.demo.v1'] = s", seed)
    p.reload()

    begin("day")
    expect(body).to_contain_text("Today’s calendar")
    for name in ["office hours", "price ceilings", "receipts", "transfer"]:
        choose(name, "Choose")
    expect(alert).to_contain_text("up to three")
    choose("receipts", "Choose")
    click("Continue")
    times = body.locator('input[type="time"]')
    expect(times).to_have_count(2)
    times.first.fill("10:00")
    click("Preview")
    expect(alert).to_contain_text("Conflicts")
    times.first.fill("11:30")
    times.last.fill("11:35")
    click("Preview")
    expect(alert).to_contain_text("Overlaps")
    times.last.fill("12:00")
    pause("day")
    shot("times")
    click("Preview")
    expect(body).to_contain_text("11:30")
    pause("day")
    expect(body).to_contain_text("Check your choices")
    expect(body).to_contain_text("11:30")
    assert raw() == seed
    p.evaluate("""() => {
      const set = Storage.prototype.setItem;
      window.calls = 0;
      Storage.prototype.setItem = function(k, v) {
        if (k === 'sophia.demo.v1' && ++calls === 1) throw Error('full');
        return set.call(this, k, v);
      };
    }""")
    click("Confirm & save")
    expect(alert).to_contain_text("Cannot save")
    assert raw() == seed
    click("Confirm & save")
    expect(body).to_contain_text("Your day is set")
    assert p.evaluate("calls") == 2
    assert len(data()["blocks"]) == len(original["blocks"]) + 2
    assert data()["tasks"] == original["tasks"]
    choose("office hours", "Calendar")
    expect(p.locator('#calendar [data-block-task="questions"]')).to_be_focused()
    assert p.input_value("#view") == date
    go("review")
    act(".ritual-history summary")
    choose("office hours", "Todo")
    expect(p.locator('[data-id="questions"] .task-edit')).to_be_focused()
    go("review")
    daily = raw()
    begin("month")
    expect(body).to_contain_text("Everyday spending")
    expect(body).not_to_contain_text("Commute survey")
    click("Continue")
    choose("Library orientation", "Archive")
    click("Continue")
    expect(body).to_contain_text("Host a revision circle")
    body.locator("select").select_option("stats")
    pause("month")
    expect(body.locator("select")).to_have_value("stats")
    click("Continue")
    choose("Microeconomics", "Make primary")
    click("Preview")
    shot("monthly")
    assert raw() == daily
    click("Confirm & save")
    expect(body).to_contain_text("Ready for the month")
    assert {e["id"] for e in data()["elements"] if e.get("archived")} == {"survey", "orientation"}
    assert next(n for n in data()["notes"] if n["id"] == "tutor")["elementId"] == "stats"
    click("Done")
    go("home")
    expect(p.locator("#primary-goal h2")).to_contain_text("Microeconomics")
    go("review")
    p.reload()
    expect(body.locator(".ritual-history summary")).to_have_count(2)
    saved = raw()
    assert json.loads(download())["data"] == data()
    act("#backup-open")
    p.set_input_files("#backup-file", dict(name="original.json", mimeType="application/json", buffer=initial_file))
    expect(p.locator("#backup-rows")).to_contain_text("Saved reviews")
    act("#backup-confirm")
    act("#backup-cancel")
    assert raw() == seed
    expect(body.locator(".ritual-history")).to_have_count(0)
    act("#backup-open")
    act("#backup-rollback")
    act("#backup-confirm")
    act("#backup-cancel")
    assert raw() == saved and data()["focus"] == original["focus"]
    expect(body.locator(".ritual-history summary")).to_have_count(2)
    act("#demo-options summary")
    p.once("dialog", lambda d: d.accept())
    with p.expect_event("load"):
        act("#empty-demo")
    expect(p.locator("#primary-goal")).to_be_hidden()
    expect(p.locator("#workspace-name")).to_have_text("Demo workspace")
    go("review")
    for kind, steps in [("day", 2), ("week", 5), ("month", 4)]:
        before = raw()
        begin(kind)
        for _ in range(steps):
            click("Skip step")
        expect(body).to_contain_text("No changes selected")
        assert raw() == before
        click("Confirm & save")
        click("Done")
    assert len(data()["reviews"]) == 3 and not any(data()[k] for k in ["tasks", "notes", "blocks", "elements"])
    with p.expect_event("load"):
        act("#switch-workspace")
    go("review")
    expect(body.locator(".ritual-history")).to_have_count(0)
    expect(p.locator("#workspace-name")).to_have_text("Personal workspace")
    assert raw("sophia.v1") == personal
    # Personal also uses the exact same flow. A local midnight after preview
    # must block approval even if nothing else in storage changed.
    demo = raw()
    begin("day")
    choose("design class", "Choose")
    click("Continue")
    click("Preview")
    p.clock.set_fixed_time("2029-01-03T15:00:00Z")
    click("Confirm & save")
    expect(alert).to_contain_text("day changed")
    assert raw("sophia.v1") == personal and raw() == demo
    p.once("dialog", lambda d: d.accept())
    click("Discard")
    begin("month")
    for _ in range(4):
        click("Skip step")
    click("Confirm & save")
    assert json.loads(raw("sophia.v1"))["reviews"][-1]["kind"] == "month"
    assert raw() == demo
    click("Undo review")
    assert raw("sophia.v1") == personal and not errors, errors
    ctx.close()
    print(width, zone, "all rituals, drafts, conflicts, verification, backup, empty state and isolation passed", flush=True)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    exercise(browser, 1280, "America/New_York", "2028-03-12T13:00:00Z", "2028-03-12")
    exercise(browser, 768, "Pacific/Auckland", "2028-02-28T20:00:00Z", "2028-02-29")
    exercise(browser, 375, "Asia/Kathmandu", "2028-12-31T03:15:00Z", "2028-12-31")
    browser.close()
