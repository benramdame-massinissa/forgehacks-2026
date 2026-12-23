import os

from playwright.sync_api import sync_playwright, expect


def exercise(browser, width):
    p = browser.new_page(viewport={"width": width, "height": 850})
    p.set_default_timeout(3000)
    p.on("pageerror", lambda e: print(e))
    p.goto("http://127.0.0.1:8080/#/para")

    def fit():
        assert p.evaluate("""[document.documentElement, ...document.querySelectorAll(
            '#book, #paper, #index, #reading, #entries, #note-results'
        )].every(e => e.scrollWidth <= e.clientWidth + 1)""")

    def stored():
        return p.evaluate("JSON.parse(localStorage['sophia.v1'])")

    def shot(name):
        fit()
        if os.getenv("NOTES_SHOTS"):
            p.screenshot(path=f"/tmp/{name}-{width}.png")

    def book():
        p.locator(".open-book").first.press("Enter")

    before = stored()
    book()
    p.click("#new-note")
    p.click("#save-note")
    expect(p.locator("#note-status")).to_contain_text("title")
    p.fill("#note-title", "Materials & references")
    p.fill("#note-body", "   ")
    p.click("#save-note")
    expect(p.locator("#note-status")).to_contain_text("Write")
    assert stored() == before
    p.fill("#note-body", "Recycled paper, linen binding and two ink samples.")
    p.press("#note-body", "Control+s")
    p.click("#new-note")
    p.fill("#note-title", "Field guide to the coast")
    body = ("Take the reader from the dunes to the water. Start with a map.\n"
            "# On location\n- Sketch the **tidal pools** at dawn\n"
            "- Record the sound of the inlet\n- Collect local names for each cove\n"
            "# Next step\nSend the ==first spread== to the printer by Friday.  \n")
    p.fill("#note-body", body)
    p.press("#note-body", "Escape")
    assert p.input_value("#note-body") == body
    p.click("#preview")
    expect(p.locator("#reading mark")).to_have_text("first spread")
    p.click("#preview")
    shot("editor")
    p.click("#save-note")
    shot("notebook")
    if width <= 760:
        p.click("#back-index")
        shot("index")
    p.fill("#within-book", "unmatched term")
    expect(p.locator("#entries")).to_contain_text("No notes found")
    p.fill("#within-book", "linen")
    expect(p.locator("#entries button")).to_have_count(1)
    p.reload()
    p.fill("#find-element", "tidal")
    shot("search")
    p.click("#note-results button")
    expect(p.locator("#reading strong")).to_have_text("tidal pools")
    p.click("#revise")
    assert p.input_value("#note-body") == body
    payload = '<img src=x onerror=alert(1)><script>alert(1)</script>'
    p.fill("#note-body", payload)
    p.press("#note-body", "Control+a")
    p.press("#note-body", "Control+b")
    p.click("#save-note")
    expect(p.locator("#reading strong")).to_have_text(payload)
    assert not p.locator("#reading img,#reading script").count()
    fit()
    p.click("#leave-book")
    p.fill("#find-element", "field guide")
    expect(p.locator("#note-results button")).to_have_count(1)
    p.fill("#find-element", "personal project")
    expect(p.locator("#note-results button")).to_have_count(2)
    p.fill("#find-element", "")
    saved = stored()
    p.click('#para button[value="studio"]')
    p.click("#archive-element")
    p.get_by_role("button", name="Notes for Personal project").click()
    if width <= 760:
        p.locator("#entries button").first.click()
    expect(p.locator("#revise")).to_be_hidden()
    expect(p.locator("#reading strong")).to_have_text(payload)
    p.click("#leave-book")
    p.get_by_role("button", name="Restore Personal project").click()
    for key in ["notes", "tasks", "blocks", "focus"]:
        assert saved[key] == stored()[key]
    book()
    if width <= 760:
        p.locator("#entries button").first.click()
    p.click("#erase")
    assert stored() == saved | {"elements": stored()["elements"]}
    p.once("dialog", lambda d: d.accept())
    p.click("#erase")
    assert stored()["notes"] == saved["notes"][:1]
    p.click("#revise")
    p.fill("#note-body", "my draft")
    p.evaluate("""() => {
      const s = JSON.parse(localStorage['sophia.v1']);
      s.notes[0].body = "another edit";
      localStorage['sophia.v1'] = JSON.stringify(s);
    }""")
    p.click("#save-note")
    expect(p.locator("#note-status")).to_contain_text("changed")
    assert p.input_value("#note-body") == "my draft"
    assert stored()["notes"][0]["body"] == "another edit"
    p.close()
    print(width, "notes passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375, 768]:
        exercise(browser, width)
    browser.close()
