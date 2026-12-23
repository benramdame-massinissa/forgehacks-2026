import json
import os
from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    p = browser.new_page(viewport={"width": width, "height": 900})
    p.set_default_timeout(3500)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto("http://127.0.0.1:8080/#/para")

    def state():
        return p.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def replace(data):
        p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", data)

    def shot(name):
        assert p.evaluate("""[document.documentElement, ...document.querySelectorAll(
            '#note-plan, .plan-card, .plan-columns, .plan-review, .plan-source'
        )].every(e => e.scrollWidth <= e.clientWidth + 1)""")
        if os.getenv("PLAN_SHOTS"):
            p.screenshot(path=f"/tmp/{name}-{width}.png")

    p.click("#add-element")
    p.fill("#edit-name", "Coastal atlas")
    p.click("#save-element")
    eid = state()["elements"][-1]["id"]
    book = f'.open-book[data-owner="{eid}"]'
    p.click(book)
    p.click("#new-note")
    p.fill("#note-title", "Field guide launch")
    body = "The first edition will cover the northern shore.\n\n- Sketch the lighthouse map\n- Send the final proof to the printer"
    p.fill("#note-body", body)
    p.click("#save-note")
    before = state()
    requests = []
    p.on("request", lambda r: requests.append(r.post_data_json) if r.method == "POST" else None)
    p.press("#plan-note", "Enter")
    assert not requests
    assert p.text_content("#source-body") == body
    shot("source")
    p.click("#generate-plan")
    expect(p.locator("#plan-status")).to_contain_text("not configured")
    assert list(requests[0]) == ["note", "catalog"]
    assert requests[0]["note"] == {"title": "Field guide launch", "body": body}
    assert [e["id"] for e in requests[0]["catalog"]] == ["studio", "study", "club", "library", eid]
    p.click("#offline-plan")
    expect(p.locator("#plan-mode")).to_have_text("Offline preview — rules, not live AI")
    assert len(requests) == 1
    cards = p.locator(".plan-card")
    expect(cards).to_have_count(2)
    if width < 760:
        p.locator(".plan-review").evaluate("e => e.scrollIntoView()")
    shot("review")
    cards.last.locator(".reject").click()
    assert state() == before
    p.press("#exit-plan", "Escape")
    mock = dict(action="Draft the lighthouse map", quote="Sketch the lighthouse map",
                duration=40, priority="high", deadline=None, elementId="past")
    p.route("**/api/note-plan", lambda route: route.fulfill(json={"actions": [mock]}))
    p.click("#plan-note")
    p.click("#generate-plan")
    expect(p.locator("#plan-status")).to_contain_text("Invalid")
    assert state() == before
    mock["elementId"] = eid
    p.click("#generate-plan")
    expect(cards).to_have_count(1)
    assert cards.locator("select[name=elementId]").input_value() == eid
    p.fill(".plan-card [name=action]", "Draw the harbor entrance")
    p.fill(".plan-card [name=duration]", "45")
    p.fill(".plan-card [name=deadline]", "2032-01-21")
    p.fill(".plan-card [name=date]", before["blocks"][0]["date"])
    p.fill(".plan-card [name=start]", "09:00")
    approve = cards.locator("[type=submit]")
    approve.click()
    expect(cards.locator("output")).to_contain_text("free time")
    assert state() == before
    p.fill(".plan-card [name=date]", "2032-01-19")
    p.fill(".plan-card [name=start]", "11:00")
    changed = state()
    changed["notes"][0]["body"] += "!"
    replace(changed)
    approve.click()
    expect(cards.locator("output")).to_contain_text("Source changed")
    assert state() == changed
    replace(before)
    approve.evaluate("b => { b.click(); b.click(); }")
    expect(cards.locator("output")).to_contain_text("Scheduled")
    after = state()
    assert len(after["tasks"]) == len(before["tasks"]) + 1
    assert len(after["blocks"]) == len(before["blocks"]) + 1
    task = after["tasks"][-1]
    assert task["sourceNoteId"] == before["notes"][0]["id"]
    assert task["deadline"] == "2032-01-21" and task["priority"] == "high"
    assert task["action"] == "Draw the harbor entrance" and task["duration"] == 45
    assert after["blocks"][-1] == dict(taskId=task["id"], date="2032-01-19", start=660)
    p.reload()
    p.click(book)
    if width < 760:
        p.click("#entries button")
    p.click("#plan-note")
    p.click("#generate-plan")
    expect(p.locator("#plan-status")).to_contain_text("already scheduled")
    assert state() == after
    p.click("#offline-plan")
    cards.first.locator(".find-slot").click()
    cards.first.locator("[type=submit]").click()
    expect(cards.first.locator("output")).to_contain_text("Scheduled")
    assert len(state()["tasks"]) == len(after["tasks"]) + 1
    assert len(state()["blocks"]) == len(after["blocks"]) + 1
    assert not errors
    p.close()
    print(width, "collaborative passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for size in [1280, 375]:
        exercise(browser, size)
    browser.close()
