"""Search and capture via the local app in isolated synthetic browser contexts."""
import os
from legacy_demo import seed_legacy_demo
from playwright.sync_api import expect, sync_playwright


def exercise(browser, width):
    p = browser.new_page(viewport=dict(width=width, height=812 if width == 375 else 900),
                         has_touch=True, timezone_id="America/New_York")
    p.clock.set_fixed_time("2028-02-28T12:00:00Z")
    p.set_default_timeout(6000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if r.resource_type in ("fetch", "xhr") else None)
    p.goto("http://127.0.0.1:8080/")
    query = p.get_by_role("combobox", name="Search saved items")
    status = p.locator("#global-status")
    press = p.keyboard.press

    def go(route):
        p.click(f'nav a[href="#/{route}"]')
        expect(p.locator("nav [aria-current]")).to_have_attribute("href", "#/" + route)

    def act(selector):
        if width == 375:
            p.tap(selector)
        else:
            p.click(selector)

    def shot(stage):
        assert p.evaluate("""document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('.global-tools button')].every(b => b.offsetHeight >= 44)
            && document.querySelector('#global-results').scrollWidth <= document.querySelector('#global-results').clientWidth""")
        if folder := os.getenv("SEARCH_SHOTS"):
            p.screenshot(path=f"{folder}/US26-{width}-{stage}.png")

    def find(text):
        act("#search-open")
        expect(query).to_be_focused()
        query.fill(text)

    def switch():
        with p.expect_navigation():
            act("#switch-workspace")
        p.wait_for_selector("#search-open")

    def read():
        return p.evaluate("localStorage['sophia.demo.v1']")

    personal = p.evaluate("localStorage['sophia.v1']")
    find("campus")
    expect(status).to_contain_text("No matches")
    press("Escape")
    expect(p.locator("#search-open")).to_be_focused()
    seed_legacy_demo(p)
    switch()
    expect(p.locator("#workspace-name")).to_have_text("Demo workspace")
    p.evaluate("""() => {
        const save = Storage.prototype.setItem;
        window.writes = [];
        Storage.prototype.setItem = function(k, v) {
            writes.push(k);
            return save.call(this, k, v);
        };
        window.seed = s => save.call(localStorage, 'sophia.demo.v1', s);
    }""")
    demo = read()
    shot("home")
    p.focus("#quick-capture")
    press("Alt+k")
    expect(query).to_be_focused()
    expect(status).to_contain_text("Find a task")
    query.fill("volleyball")
    expect(status).to_contain_text("No matches")
    query.fill("campus")
    expect(p.locator("#global-results [role=group]")).to_have_count(4)
    expect(query).to_have_attribute("aria-activedescendant", "result-0")
    shot("search")
    press("ArrowUp")
    expect(query).to_have_attribute("aria-activedescendant", "result-8")
    press("ArrowDown")
    expect(query).to_have_attribute("aria-activedescendant", "result-0")
    press("Escape")
    expect(p.locator("#quick-capture")).to_be_focused()

    go("tasks")
    p.fill("#task-search", "filtered out")
    press("Alt+c")
    press("Alt+k")
    expect(p.locator("#task-search")).to_be_focused()
    expect(p.locator("#search-dialog")).to_be_hidden()
    find("three-stop")
    press("Enter")
    expect(p.locator('[data-id="route"] .task-edit')).to_be_focused()
    expect(p.locator("#todo details")).to_have_attribute("open", "")
    press("Alt+Shift+f")
    expect(p.locator("#task-search")).to_be_focused()
    press("Alt+n")
    p.fill("#task-title", "Unfinished editor")
    press("Alt+c")
    press("Control+k")
    expect(p.locator("#task-title")).to_be_focused()
    expect(p.locator("#task-title")).to_have_value("Unfinished editor")
    press("Escape")
    go("calendar")
    p.select_option("#cal-filter", "audio")
    find("first three pins")
    press("ArrowUp")
    press("Enter")
    expect(p.locator("#view")).to_have_value("2028-02-29")
    expect(p.locator('#calendar [data-block-task="pins"]')).to_be_focused()
    go("para")
    p.fill("#find-element", "filtered out")
    p.check("#linked-only")
    find("concert")
    expect(p.locator("#global-results [role=option] small")).to_have_text(
        ["Archived · Winter concert", "Archived · Projects"])
    shot("archive")
    act("#result-1")
    expect(p.locator("#para section:focus")).to_contain_text("Winter concert")
    find("stage plot")
    press("Enter")
    expect(p.locator("#reading")).to_be_focused()
    expect(p.locator("#reading h3")).to_have_text("Concert handover")
    expect(p.locator("#revise")).to_be_hidden()
    press("Alt+c")
    expect(p.locator("#book")).to_be_visible()
    press("Escape")
    go("home")
    p.evaluate("""() => {
        const d = JSON.parse(localStorage['sophia.demo.v1']);
        d.notes.push({...d.notes[0], id:'other', title:'<img src=x> 🎙', body:'*.[?] & Café'});
        seed(JSON.stringify(d));
    }""")
    find("*.[?]")
    expect(p.locator("#result-0")).to_contain_text("<img src=x>")
    expect(p.locator("#global-results img")).to_have_count(0)
    act("#result-0")
    expect(p.locator("#reading h3")).to_have_text("<img src=x> 🎙")
    press("Escape")
    find("café")
    p.evaluate("seed", demo)
    press("Enter")
    expect(status).to_contain_text("Workspace changed")
    expect(p.locator("#global-results [role=option]")).to_have_count(0)
    press("Escape")
    assert read() == demo and not p.evaluate("writes")

    for route in ["home", "tasks", "calendar", "para"]:
        go(route)
        press("Alt+c")
        expect(p.locator("#raw")).to_be_focused()
        expect(p.locator("#mode")).to_have_value("offline")
        p.fill("#raw", "Write lab summary 25 min")
    press("Enter")
    expect(p.locator("#duration")).to_have_value("25")
    p.fill("#action", "Write stereo lab summary")
    go("home")
    act("#quick-capture")
    expect(p.locator("#action")).to_be_focused()
    expect(p.locator("#action")).to_have_value("Write stereo lab summary")
    shot("proposal")
    assert read() == demo and not p.evaluate("writes")
    act("#review button:first-of-type")
    expect(p.locator("#review")).to_be_hidden()
    assert p.evaluate("writes") == ["sophia.demo.v1"]
    assert p.evaluate("""() => {
        const d = JSON.parse(localStorage['sophia.demo.v1']);
        return d.tasks.length === 9 && d.blocks.length === 7 &&
            d.tasks.at(-1).action === 'Write stereo lab summary' && d.tasks.at(-1).id === d.blocks.at(-1).taskId;
    }""")
    assert p.evaluate("localStorage['sophia.v1']") == personal
    if width == 1280:
        benchmark(p)
    p.click("#demo-options summary")
    p.once("dialog", lambda d: d.accept())
    with p.expect_navigation():
        p.click("#empty-demo")
    expect(p.locator("#hub-para")).to_contain_text("Add an element")
    find("lab")
    expect(status).to_contain_text("workspace is empty")
    press("Escape")
    switch()
    expect(p.locator("#workspace-name")).to_have_text("Personal workspace")
    find("lab")
    expect(status).to_contain_text("No matches")
    assert p.evaluate("localStorage['sophia.v1']") == personal
    assert not errors, errors
    p.close()
    print(width, "search and quick capture passed")


def benchmark(p):
    # Extend the demo with non-overlapping future bookings and multiline notes.
    p.evaluate("""async () => {
        const { validateWorkspace } = await import('/backup.js');
        const d = JSON.parse(localStorage['sophia.demo.v1']);
        for (let i=0; i<50; i++)
            d.elements.push({id:'group'+i, name:'Research lab '+i, group:'Projects', archived:i%10===0});
        for (let i=0; i<500; i++) {
            const elementId = 'group'+(i%50);
            d.tasks.push({id:'todo'+i, action:'Review transcript '+i, elementId, done:i%3===0, duration:30});
            if (i<250) d.notes.push({...d.notes[0], id:'paper'+i, elementId, title:'Interview '+i,
                body:('Field notes on speakers, recording levels and room acoustics.\\n').repeat(12)});
            if (i<300) d.blocks.push({taskId:'todo'+i, start:480+30*(i%10),
                date:'2029-01-'+String(1+Math.floor(i/10)).padStart(2,'0')});
        }
        validateWorkspace(d);
        seed(JSON.stringify(d));
    }""")
    p.reload()
    p.wait_for_selector("#todo .row", state="attached")
    opened = p.evaluate("""() => {
        const start = performance.now();
        document.getElementById('search-open').click();
        void document.getElementById('search-dialog').offsetHeight;
        return performance.now() - start;
    }""")
    times = p.evaluate("""() => {
        const input = document.getElementById('global-query'), list = document.getElementById('global-results');
        const samples = [];
        for (let i=0; i<30; i++) {
            input.value = ['lab', 'acoustics', '2029-01', 'absent phrase', 'transcript'][i%5];
            const start = performance.now();
            input.dispatchEvent(new Event('input'));
            void list.offsetHeight;
            if (i>=5) samples.push(performance.now()-start);
            if (list.querySelectorAll('[role=option]').length > 20) throw Error('Result cap exceeded');
        }
        return samples.sort((a,b) => a-b);
    }""")
    expect(p.locator("#results-tasks")).to_contain_text("5 of 500")
    expect(p.locator("#results-calendar")).to_contain_text("5 of 300")
    print(f"Dialog open {opened:.1f} ms, 25 input events through layout, median {times[12]:.1f} ms, p95 {times[23]:.1f} ms")
    p.keyboard.press("Escape")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 768, 375]:
        exercise(browser, width)
    browser.close()
