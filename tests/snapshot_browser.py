from playwright.sync_api import sync_playwright


def exercise(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 850},
                            timezone_id="America/New_York")
    page.set_default_timeout(5000)
    page.clock.set_fixed_time("2026-07-01T22:00:00Z")  # 18:00 local
    page.goto("http://127.0.0.1:8080")
    section = page.locator('#catalog')

    def stored():
        return page.evaluate("JSON.parse(localStorage.getItem('sophia.v1'))")

    def reload_with(state):
        page.evaluate("s => localStorage.setItem('sophia.v1', JSON.stringify(s))", state)
        page.reload()
        page.locator("nav").get_by_role("link", name="P.A.R.A").click()
        page.get_by_role("heading", name="PARA", exact=True).wait_for()
        page.wait_for_selector("#para article")

    def check_snapshot(counts):
        page.locator("nav").get_by_role("link", name="P.A.R.A").click()
        page.get_by_role("heading", name="PARA", exact=True).wait_for()
        page.wait_for_selector("#para article")
        groups = ["Projects", "Areas", "Resources", "Archives"]
        assert section.locator("article h3").all_text_contents() == [
            f"{group} {n}"
            for group, n in zip(groups, counts)
        ]
        assert section.locator("#add-element").is_visible()
        assert section.locator("small").all_text_contents() == ["No items yet"] * counts.count(0)
        for group, card in zip(groups, section.locator("article").all()):
            assert card.locator("div").all_text_contents() == [
                e["name"] for e in stored()["elements"]
                if ("Archives" if e.get("archived") else e["group"]) == group
            ]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    check_snapshot([1, 2, 1, 1])
    legacy = stored()
    catalog = legacy.pop("elements")
    reload_with(legacy)
    assert stored() == {**legacy, "elements": catalog}
    page.get_by_role("link", name="Home").click()
    page.get_by_role("heading", name="Home", exact=True).wait_for()
    assert page.inner_text("#next") == "No upcoming action"

    # Archive one area, remove a resource and add a project in persisted data.
    catalog[1]["archived"] = True
    catalog = [e for e in catalog if e["id"] != "library"]
    catalog.append({"id": "new", "group": "Projects", "name": "New project"})
    reload_with({**legacy, "elements": catalog})
    check_snapshot([2, 1, 0, 2])
    page.locator("nav").get_by_role("link", name="Todo").click()
    page.get_by_role("heading", name="Tasks", exact=True).wait_for()
    assert "Classes" in page.inner_text("#todo")
    page.click("#assistant summary")
    page.select_option("#mode", "offline")
    page.fill("#raw", "Draft plan 20 min")
    page.press("#raw", "Enter")
    page.wait_for_selector("#review")
    assert page.locator('#element option[value="study"]').count() == 0
    assert page.input_value("#element") == "studio"
    page.fill("#start", "18:30")
    page.click("#review button")
    check_snapshot([2, 1, 0, 2])
    page.reload()
    check_snapshot([2, 1, 0, 2])
    state = stored()
    assert state["elements"] == catalog
    for key in ["tasks", "blocks"]:
        assert state[key][:2] == legacy[key] and len(state[key]) == 3
    page.get_by_role("link", name="Home").click()
    page.get_by_role("heading", name="Home", exact=True).wait_for()
    assert page.inner_text("#next").splitlines() == ["Next action · Draft plan", "18:30"]
    assert page.locator("#todo .row").count() == page.locator("#calendar .agenda-event").count() == 3

    state["tasks"].append({"id": "future", "action": "Call coach", "elementId": "missing",
                           "duration": 20, "done": False})
    state["blocks"].append({"taskId": "future", "date": "2026-07-02", "start": 480})
    page.clock.set_fixed_time("2026-07-01T22:35:00Z")
    reload_with(state)
    check_snapshot([2, 1, 0, 2])
    page.locator("nav").get_by_role("link", name="Todo").click()
    page.get_by_role("heading", name="Tasks", exact=True).wait_for()
    assert "Unknown element" in page.inner_text("#todo")
    page.get_by_role("link", name="Home").click()
    page.get_by_role("heading", name="Home", exact=True).wait_for()
    assert page.inner_text("#next").splitlines() == ["In progress · Draft plan", "18:30"]
    page.locator("nav").get_by_role("link", name="Todo").click()
    page.get_by_role("heading", name="Tasks", exact=True).wait_for()
    page.get_by_label("Complete Draft plan").check()
    page.get_by_role("link", name="Home").click()
    page.get_by_role("heading", name="Home", exact=True).wait_for()
    assert page.inner_text("#next").splitlines() == ["Next action · Call coach", "2026-07-02 · 08:00"]
    page.locator("nav").get_by_role("link", name="Todo").click()
    page.get_by_role("heading", name="Tasks", exact=True).wait_for()
    page.get_by_label("Complete Call coach").check()
    page.get_by_role("link", name="Home").click()
    page.get_by_role("heading", name="Home", exact=True).wait_for()
    assert page.inner_text("#next") == "No upcoming action"
    page.reload()
    check_snapshot([2, 1, 0, 2])
    assert stored()["blocks"] == state["blocks"]
    page.close()
    print(width, "snapshot passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path="/usr/bin/chromium")
    for width in [1280, 375]:
        exercise(browser, width)
    browser.close()
