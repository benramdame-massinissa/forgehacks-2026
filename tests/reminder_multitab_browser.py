"""Real shared Chromium storage and Web Locks. Only the OS notification is simulated."""
import os
from playwright.sync_api import expect, sync_playwright

URL = "http://127.0.0.1:8080/"
LOCK = "sophia.v1.alert."
REPEATS = int(os.getenv("REMINDER_TRIALS", "10"))
TOGGLE = "#alert-toggle"
ROWS = "#reminder-rows"
EDIT = '[data-action$=".edit"]'
ACK = '[data-action$=".ack"]'
SNOOZE = '[data-action$=".snooze"]'
DELETE = '[data-action$=".delete"]'
SPY = """
window.attempts = [];
window.Notification = class {
    static permission = 'granted';
    constructor(title, options) { attempts.push([title, options]); }
};
// Simulate a renderer which cannot see another tab's legacy receipt yet.
// Preserve read-your-own-write verification and all planner reads.
const get = Storage.prototype.getItem, set = Storage.prototype.setItem;
const own = new Set();
Storage.prototype.getItem = function(k) {
    if (window.stale && k.startsWith('sophia.v1.alert.') && !own.has(k)) return null;
    return get.call(this, k);
};
Storage.prototype.setItem = function(k, v) {
    set.call(this, k, v);
    own.add(k);
};
"""


def context(browser, width, errors):
    c = browser.new_context(viewport=dict(width=width, height=900), has_touch=width == 375,
                            timezone_id="UTC")
    c.set_default_timeout(6000)
    c.clock.install(time="2028-02-28T11:59:00Z")
    c.clock.pause_at("2028-02-28T12:00:00Z")
    c.add_init_script(SPY)
    c.on("weberror", lambda e: errors.append(str(e.error)))
    c.on("request", lambda r: errors.append(r.url) if r.resource_type in ("fetch", "xhr") else None)
    return c


def act(p, selector):
    if p.viewport_size["width"] == 375:
        p.tap(selector)
    else:
        p.press(selector, "Enter")


def tab(c):
    p = c.new_page()
    p.goto(URL)
    act(p, "#reminder-open")
    assert not p.evaluate("document.hidden")
    return p


def hold(p):
    p.evaluate("""name => new Promise(ready => {
        navigator.locks.request(name, () => new Promise(done => {
            window.release = done;
            ready();
        }));
    })""", LOCK)


def drain(p, release=False):
    p.evaluate("""([name, release]) => {
        if (release) window.release();
        return navigator.locks.request(name, () => {});
    }""", [LOCK, release])


def queued(p, n):
    p.wait_for_function("""async ([name, n]) =>
        new Set((await navigator.locks.query()).pending.filter(l => l.name === name)
            .map(l => l.clientId)).size >= n""",
        arg=[LOCK, n], polling=20)


def count(pages):
    attempts = [a for p in pages for a in p.evaluate("attempts")]
    assert all(a == ["Sophia", {"body": "Check your reminders.", "tag": "sophia.v1.due"}]
               for a in attempts)
    return len(attempts)


def wake(p):
    p.evaluate("window.dispatchEvent(new Event('focus'))")


def stress(browser, width):
    errors = []
    c = context(browser, width, errors)
    pages = [tab(c)]
    act(pages[0], TOGGLE)
    expected = 0
    for size in (2, 3):
        pages.append(tab(c))
        for trial in range(REPEATS):
            # Replace only the synthetic schedule. Queue every contender behind
            # one barrier, alternating the writer and delayed receipt visibility.
            writer = pages[trial % size]
            hold(writer)
            rid = f"w{width}-n{size}-t{trial}"
            for p in pages:
                p.evaluate("stale => window.stale = stale", trial % 2 == 1)
            writer.evaluate("""id => {
                const state = JSON.parse(localStorage['sophia.v1']);
                state.reminders = [{ id, taskId:'lecture', mode:'fixed', at:Date.now() }];
                localStorage.setItem('sophia.v1', JSON.stringify(state));
            }""", rid)
            for p in pages:
                p.wait_for_function("id => JSON.parse(localStorage['sophia.v1']).reminders[0].id === id",
                                    arg=rid)
                wake(p)
                if trial == 0 and p == pages[-1]:
                    act(p, TOGGLE)
                expect(p.locator(ROWS)).to_contain_text("Due now")
                expect(p.locator(TOGGLE)).to_have_text("Turn off alerts")
            queued(writer, size)
            drain(writer, release=True)
            expected += 1
            assert count(pages) == expected, (width, size, trial, "delivery")
            for p in reversed(pages):
                wake(p)
            drain(writer)
            assert count(pages) == expected, (width, size, trial, "retry")
        print(width, size, "tabs", REPEATS, "barrier races passed")

    # Reload without any legacy mirror. The committed receipt must suffice.
    pages[0].evaluate("""() => {
        for (const k of Object.keys(localStorage))
            if (k.startsWith('sophia.v1.alert.')) localStorage.removeItem(k);
    }""")
    for p in pages:
        p.reload()
        act(p, "#reminder-open")
        expect(p.locator(TOGGLE)).to_have_text("Enable alerts")
        act(p, TOGGLE)
    drain(pages[0])
    assert count(pages) == 0
    assert not errors, errors
    c.close()


def lifecycle(browser, width):
    errors = []
    c = context(browser, width, errors)
    a = tab(c)
    act(a, "#reminder-add")
    a.fill("#reminder-at", "2028-02-28T12:01")
    act(a, "#reminder-save")
    act(a, TOGGLE)
    b = tab(c)
    act(b, TOGGLE)
    expect(b.locator(ROWS)).to_contain_text("Upcoming")
    c.clock.fast_forward(59999)
    assert count([a, b]) == 0
    a.close()
    c.clock.fast_forward(1)
    b.wait_for_function("attempts.length === 1")
    a = tab(c)
    act(a, TOGGLE)
    drain(a)
    assert count([a, b]) == 1

    act(a, EDIT)
    act(b, SNOOZE)
    a.fill("#reminder-at", "2028-02-28T15:00")
    act(a, "#reminder-save")
    expect(a.locator("#reminder-status")).to_contain_text("changed")
    expect(a.locator(ROWS)).to_contain_text("Snoozed")
    hold(a)
    c.clock.fast_forward(600000)
    queued(a, 2)
    drain(a, release=True)
    assert count([a, b]) == 2

    # Change a due reminder while another tab is waiting to notify.
    for action, expected in [(ACK, "Acknowledged"), (DELETE, "No reminders yet")]:
        hold(a)
        act(b, EDIT)
        b.fill("#reminder-at", "2028-02-28T12:03")
        act(b, "#reminder-save")
        expect(a.locator(ROWS)).to_contain_text("Overdue")
        queued(a, 2)
        act(a, action)
        expect(b.locator(ROWS)).to_contain_text(expected)
        drain(a, release=True)
        assert count([a, b]) == 2
    for p in (a, b):
        p.reload()
        act(p, "#reminder-open")
        act(p, TOGGLE)
        expect(p.locator(ROWS)).to_contain_text("No reminders yet")
    drain(a)
    assert count([a, b]) == 0 and not errors, errors
    c.close()
    print(width, "close 1 ms before due, snooze, stale edit, acknowledgement, deletion and reload passed")


def unavailable(browser, width):
    errors = []
    c = context(browser, width, errors)
    p = tab(c)
    act(p, "#reminder-add")
    p.fill("#reminder-at", "2028-02-28T11:00")
    act(p, "#reminder-save")
    for failure, script in [
        ("locks missing", "Object.defineProperty(navigator, 'locks', {value:undefined})"),
        ("database missing", "Object.defineProperty(window, 'indexedDB', {value:undefined})"),
        ("denied", "Notification.permission = 'denied'"),
        ("lock rejected", "navigator.locks.request = () => Promise.reject(Error())"),
        ("open failed", "indexedDB.open = () => { throw Error() }"),
        ("aborted", """const transaction = IDBDatabase.prototype.transaction;
            IDBDatabase.prototype.transaction = function(...args) {
                const tx = transaction.apply(this, args);
                queueMicrotask(() => tx.abort());
                return tx;
            }"""),
        ("quota", """Storage.prototype.setItem = () => { throw Error() }"""),
    ]:
        p.reload()
        p.evaluate("() => {" + script + "}")
        act(p, "#reminder-open")
        if failure in ("locks missing", "database missing", "denied"):
            expect(p.locator(TOGGLE)).to_be_disabled()
        else:
            act(p, TOGGLE)
            expect(p.locator("#alert-status")).to_contain_text("failed")
        expect(p.locator(ROWS)).to_contain_text("Overdue")
        assert count([p]) == 0, failure
    # A quota failure after commit must not allow a retry in a fresh tab.
    b = tab(c)
    act(b, TOGGLE)
    drain(b)
    assert count([b]) == 0
    act(b, ACK)
    expect(p.locator(ROWS)).to_contain_text("Acknowledged")
    assert not errors, errors
    c.close()
    print(width, "unsupported APIs, denial, rejected lock, open failure, abort and quota passed")


def handoff(browser, width):
    errors = []
    c = context(browser, width, errors)
    a, b = tab(c), tab(c)
    act(a, "#reminder-add")
    a.fill("#reminder-at", "2028-02-28T11:00")
    act(a, "#reminder-save")
    expect(b.locator(ROWS)).to_contain_text("Overdue")
    hold(a)
    for p in (a, b):
        act(p, TOGGLE)
    queued(a, 2)
    a.evaluate("Notification.permission = 'denied'")
    b.evaluate("Object.defineProperty(document, 'hidden', {value:true, configurable:true})")
    drain(a, release=True)
    assert count([a, b]) == 0
    b.evaluate("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))")
    drain(b)
    assert count([a, b]) == 1

    # Simulate a cancelled occurrence just after the durable claim commits.
    b.evaluate("""() => {
        const transaction = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function(...args) {
            const tx = transaction.apply(this, args);
            tx.addEventListener('complete', () => {
                document.querySelector('[data-action$=".delete"]')?.click();
            });
            return tx;
        };
    }""")
    act(b, EDIT)
    b.fill("#reminder-at", "2028-02-28T11:30")
    act(b, "#reminder-save")
    drain(b)
    expect(a.locator(ROWS)).to_contain_text("No reminders yet")
    assert count([a, b]) == 1
    assert not errors, errors
    c.close()
    print(width, "revocation, hidden tab, visibility recovery and cancellation at commit passed")


def workspaces(browser):
    errors = []
    c = context(browser, 1280, errors)
    personal, demo = tab(c), tab(c)
    act(demo, "#reminder-close")
    demo.once("dialog", lambda d: d.accept())
    with demo.expect_navigation():
        act(demo, "#switch-workspace")
    expect(demo.locator("#workspace-name")).to_have_text("Demo workspace")
    act(demo, "#reminder-open")
    for p, key in [(personal, "sophia.v1"), (demo, "sophia.demo.v1")]:
        p.evaluate("""key => {
            const state = JSON.parse(localStorage[key]);
            const tasks = state.tasks.filter(t => t.done === false);
            state.reminders = tasks.slice(0, 2).map((t, i) => ({
                id:'shared-' + i, taskId:t.id, mode:'fixed', at:Date.now()
            }));
            localStorage.setItem(key, JSON.stringify(state));
        }""", key)
        wake(p)
        expect(p.locator("#reminder-count")).to_have_text("2")
    # Old receipts are already sufficient, even in a fresh database.
    personal.evaluate("""() => {
        for (const i of [0, 1]) localStorage.setItem('sophia.v1.alert.shared-' + i + '.' + Date.now(), '1');
    }""")
    act(personal, TOGGLE)
    drain(personal)
    assert count([personal]) == 0
    personal.evaluate("localStorage.removeItem('sophia.v1.alert.shared-1.' + Date.now())")
    wake(personal)
    drain(personal)
    assert count([personal]) == 1
    act(demo, TOGGLE)
    demo.evaluate("navigator.locks.request('sophia.demo.v1.alert.', () => {})")
    assert demo.evaluate("attempts") == [["Sophia", {"body": "Check your reminders.", "tag": "sophia.demo.v1.due"}]]
    act(demo, '[data-action="shared-1.ack"]')
    expect(personal.locator("#reminder-count")).to_have_text("2")
    expect(demo.locator("#reminder-count")).to_have_text("1")
    assert not errors, errors
    c.close()
    print("Legacy receipts, grouping, privacy and matching IDs in Personal and Demo passed")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    workspaces(browser)
    for width in [1280, 768, 375]:
        stress(browser, width)
        lifecycle(browser, width)
        unavailable(browser, width)
        handoff(browser, width)
    browser.close()
