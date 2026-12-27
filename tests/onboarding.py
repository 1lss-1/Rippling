"""Playwright smoke test for a synthetic lab build served on localhost."""
import os
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

origin = os.getenv("LAB_ORIGIN", "http://127.0.0.1:5175")
assert urlsplit(origin).hostname in ("localhost", "127.0.0.1")


def check(browser, role, width, height):
    page = browser.new_page(viewport={"width": width, "height": height},
                            reduced_motion="reduce" if role == "admin" else "no-preference")
    page.goto(f"{origin}/?role={role}")
    tour = page.locator("[data-step][data-phase]")
    tour.wait_for()
    visited = []
    for i in range(45):
        primary = tour.locator(".btn-primary:enabled")
        primary.wait_for()
        key = tour.get_attribute("data-step")
        phase = tour.get_attribute("data-phase")
        visited.append((key, phase))
        if key == "layouts" and role == "admin":
            tour.get_by_text("双列瀑布流").click()
        box = primary.bounding_box()
        assert 0 <= box["y"] <= height - box["height"] + 1
        if phase == "entry" and i % 2 == 0:
            tour.locator(".aim").click()
        else:
            primary.click()
        if key == "finish":
            break
        page.wait_for_function("""([step,phase])=>{
          const el = document.querySelector('[data-step][data-phase]');
          return el && (el.dataset.step !== step || el.dataset.phase !== phase);
        }""", arg=[key, phase])
    tour.wait_for(state="detached")
    required = ["post-detail", "compose", "search", "blocks", "apps", "messages", "profile"]
    if role != "student":
        required.extend(["admin", "reports", "tickets", "notice", "users"])
    if role == "super":
        required.append("usage")
    for key in required:
        assert visited.index((key, "entry")) < visited.index((key, "explain"))
    page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    check(browser, "student", 360, 640)
    check(browser, "admin", 390, 750)
    check(browser, "super", 1366, 810)
    browser.close()
