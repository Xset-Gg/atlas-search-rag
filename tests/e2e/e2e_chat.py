import sys
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error",) else None)
    page.on("response", lambda r: errors.append(f"HTTP {r.status} {r.url}") if r.status >= 400 else None)
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.goto(f"{BASE}/chat", wait_until="networkidle")
    page.wait_for_timeout(1500)
    page.screenshot(path="tests/e2e/chat-real-1.png")
    print("empty-state visible:", page.get_by_text("Ask your documents anything").is_visible())

    page.get_by_label("Message").fill("How many days of annual leave do employees get?")
    page.get_by_label("Message").press("Enter")
    page.wait_for_selector("text=Extractive · local, no LLM", timeout=15000)
    page.wait_for_timeout(800)
    page.screenshot(path="tests/e2e/chat-real-2.png")
    cite = page.locator("button", has_text="employee_handbook.txt").first
    print("citation chip visible:", cite.is_visible())
    cite.click()
    page.wait_for_selector("[role=dialog]", timeout=8000)
    page.wait_for_timeout(1200)
    print("drawer cited chunk:", page.get_by_text("Cited").is_visible())
    page.screenshot(path="tests/e2e/chat-real-3.png")
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)

    page.get_by_label("Message").fill("Who is the CEO of Northwind?")
    page.get_by_label("Message").press("Enter")
    page.wait_for_selector("text=Not in documents", timeout=15000)
    print("refusal shown:", page.get_by_text("I couldn't find this in your uploaded documents").is_visible())
    page.wait_for_timeout(500)
    page.screenshot(path="tests/e2e/chat-real-4.png")

    print("messages in thread:", page.locator("[role=dialog]").count() and 0, "user bubbles:",
          page.locator("p.whitespace-pre-line").count())
    browser.close()

print("ERRORS:", errors if errors else "none")
