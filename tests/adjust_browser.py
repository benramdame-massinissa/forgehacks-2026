import os
from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    p = browser.new_page(viewport=dict(width=width, height=850), has_touch=True,
                         timezone_id="America/New_York")
    p.set_default_timeout(3500)
    p.clock.set_fixed_time("2026-07-14T15:24:00Z")
    p.goto("http://127.0.0.1:8080/#/calendar")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.method == "POST" else None)

    def read():
        return p.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def write(state):
        p.evaluate("s => localStorage['sophia.v1']=JSON.stringify(s)", state)

    def shot(stage):
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if os.getenv("ADJUST_SHOTS"):
            p.screenshot(path=f"/workspace/scratch/US23-{width}-{stage}.png")

    seed = read()
    seed["blocks"][0].update(id="stable", origin="manual")
    seed["tasks"][0].update(deadline="2026-07-15", action="Sketch the garden")
    write(seed)
    p.evaluate("localStorage['sophia.demo.v1']='untouched'")
    p.reload()
    card = p.locator('.timed[data-block-task="lecture"]')
    confirm = p.locator("#adjust-confirm")
    cdp = p.context.new_cdp_session(p)

    def touch(kind, x=None, y=None):
        cdp.send("Input.dispatchTouchEvent", dict(type="touch"+kind,
                 touchPoints=[] if x is None else [dict(x=x, y=y)]))

    def drag(grip="move", minutes=60, across=False, stop="", capture=False):
        box = card.locator("."+grip).bounding_box()
        x, y = box["x"]+box["width"]/2, box["y"]+box["height"]/2
        end = y + minutes*p.locator(".chosen").first.bounding_box()["height"]/720
        to = x+80 if across else x
        if width == 375:
            touch("Start", x, y)
            touch("Move", to, end)
            expect(p.locator("#adjust-tip")).to_be_visible()
            if capture:
                shot("preview")
            touch(stop or "End")
        else:
            p.mouse.move(x, y)
            p.mouse.down()
            p.mouse.move(to, end, steps=6)
            expect(p.locator("#adjust-tip")).to_be_visible()
            if capture:
                shot("preview")
            if stop == "Escape":
                p.keyboard.press(stop)
            if stop == "outside":
                p.mouse.move(1, 1)
            p.mouse.up()

    p.locator("#adjust-tools").evaluate("e => e.scrollIntoView()")
    limited = read()
    limited["tasks"][0]["deadline"] = "2026-07-14"
    write(limited)
    p.reload()
    p.locator("#adjust-tools").evaluate("e => e.scrollIntoView()")
    drag(across=True)
    expect(confirm).to_be_disabled()
    expect(p.locator("#adjust-check")).to_contain_text("deadline")
    p.click("#adjust-cancel")
    assert read() == limited
    write(seed)
    p.reload()
    p.locator("#adjust-tools").evaluate("e => e.scrollIntoView()")
    shot("before")
    drag(stop="Cancel" if width == 375 else "Escape")
    expect(confirm).to_be_hidden()
    if width != 375:
        drag(stop="outside")
        expect(confirm).to_be_hidden()
    drag(minutes=-60, across=True, capture=True)
    assert read() == seed
    expect(confirm).to_be_enabled()
    confirm.evaluate("e => {e.click(); e.click()}")
    moved = read()
    assert moved["blocks"][0] == dict(seed["blocks"][0], date="2026-07-15", start=480)
    assert moved["tasks"] == seed["tasks"]
    shot("after")
    blocked = read()
    blocked["blocks"][1]["start"] = 540
    write(blocked)
    p.click("#adjust-undo")
    expect(p.locator("#adjust-status")).to_contain_text("Overlaps")
    assert read() == blocked
    write(moved)
    p.click("#adjust-undo")
    assert read() == seed
    p.click('#modes [value="day"]')
    card.press("Enter")
    expect(p.locator("#task-dialog")).to_be_visible()
    p.keyboard.press("Escape")
    drag("resize", -60)
    expect(confirm).to_be_disabled()
    p.click("#adjust-cancel")
    drag("resize", 30)
    stale = read()
    stale["tasks"][0]["action"] = "Updated elsewhere"
    write(stale)
    confirm.click()
    expect(p.locator("#adjust-check")).to_contain_text("changed")
    assert read() == stale
    p.keyboard.press("Escape")
    write(seed)
    drag("resize", 30)
    confirm.click()
    p.reload()
    assert read()["tasks"][0] == dict(seed["tasks"][0], duration=90)
    assert read()["blocks"] == seed["blocks"]
    assert p.evaluate("localStorage['sophia.demo.v1']") == "untouched"
    personal = read()
    p.evaluate("""s => {
        sessionStorage['sophia.workspace']='demo';
        localStorage['sophia.demo.v1']=JSON.stringify(s);
    }""", seed)
    p.reload()
    p.click('#modes [value="day"]')
    drag()
    confirm.click()
    assert p.evaluate("JSON.parse(localStorage['sophia.demo.v1']).blocks[0].start") == 600
    assert read() == personal
    assert not errors, errors
    p.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [375, 768, 1280]:
        exercise(browser, width)
        print(width, "calendar adjustments passed")
    browser.close()
