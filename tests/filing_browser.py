import os
from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    p = browser.new_page(viewport={"width": width, "height": 850})
    p.set_default_timeout(5000)
    errors, requests = [], []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: requests.append(r.post_data_json) if r.method == "POST" else None)
    p.goto("http://127.0.0.1:8080/#/para")

    def state():
        return p.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def replace(data):
        p.evaluate("s => localStorage['sophia.v1'] = JSON.stringify(s)", data)

    def shot(name):
        assert p.evaluate("""[document.documentElement, document.querySelector('#filing'),
            document.querySelector('#paper')].every(e => e.scrollWidth <= e.clientWidth + 1)""")
        if os.getenv("FILING_SHOTS"):
            p.screenshot(path=f"/tmp/filing-{name}-{width}.png")

    p.click('.open-book[data-owner="study"]')
    p.click("#new-note")
    p.fill("#note-title", "Tidal pools · Reading list")
    p.fill("#note-body", "Keep these references for the ecology thesis.\n- Review the North Sea field guide")
    p.click("#save-note")
    before = state()
    p.click("#file-note")
    expect(p.locator("#file-target")).to_have_value("library")
    shot("local")
    p.click("#file-next")
    expect(p.locator("#file-target")).to_have_value("studio")
    p.click("#file-reject")
    assert not requests and state() == before
    p.click("#file-note")
    p.click("#file-ai")
    expect(p.locator("#file-status")).to_contain_text("not configured")
    assert set(requests[0]) == {"note", "catalog"}
    assert [e["id"] for e in requests[0]["catalog"]] == ["studio", "club", "library"]
    reply = {"elementId": "study", "reason": "These references belong on your reading list."}
    p.route("**/api/file-note", lambda route: route.fulfill(json=reply))
    p.click("#file-ai")
    expect(p.locator("#file-status")).to_contain_text("Invalid")
    reply["elementId"] = "library"
    p.click("#file-ai")
    expect(p.locator("#file-mode")).to_contain_text("OpenAI")
    reply["elementId"] = "studio"
    reply["reason"] = "The thesis is a project with a defined outcome."
    p.click("#file-next")
    expect(p.locator("#file-target")).to_have_value("studio")
    assert [e["id"] for e in requests[-1]["catalog"]] == ["studio", "club"]
    assert state() == before
    p.select_option("#file-target", "library")
    p.click("#file-approve")
    expect(p.locator("#file-status")).to_contain_text("Moved to Resources")
    shot("moved")
    assert state()["notes"][0]["elementId"] == "library"
    p.click("#undo-file")
    assert state()["notes"][0] == dict(before["notes"][0], filingRevision=2)
    p.click("#dismiss-file")
    p.click("#file-note")
    p.select_option("#file-target", "studio")
    p.click("#file-approve")
    expect(p.locator("#file-status")).to_contain_text("Moved to Projects")
    changed = state()
    changed["elements"][1]["archived"] = True
    replace(changed)
    p.click("#undo-file")
    expect(p.locator("#file-status")).to_contain_text("Cannot undo")
    assert state() == changed
    replace(before)
    p.reload()
    p.click('.open-book[data-owner="study"]')
    if width < 760:
        p.click("#entries button")
    p.click("#file-note")
    changed = state()
    changed["notes"][0]["body"] = "Another tab"
    replace(changed)
    p.click("#file-approve")
    expect(p.locator("#file-status")).to_contain_text("Source changed")
    assert state() == changed and not errors, errors
    p.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        exercise(browser, width)
        print(width, "filing passed")
    browser.close()
