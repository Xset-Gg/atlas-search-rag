import re
from playwright.sync_api import sync_playwright, expect

BASE = "http://localhost:3000"
problems = []

def check(label, cond):
    print(("PASS " if cond else "FAIL ") + label)
    if not cond:
        problems.append(label)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    page_errors = []
    page.on("pageerror", lambda e: page_errors.append(str(e)))

    # 1. Upload through the documents page
    page.goto(f"{BASE}/documents", wait_until="networkidle")
    page.set_input_files("#file-input", "tests/e2e/upload_test.txt")
    expect(page.get_by_text("Queued “upload_test.txt”")).to_be_visible(timeout=10000)
    row = page.locator("tr", has_text="upload_test.txt")
    expect(row.get_by_text("ready", exact=True)).to_be_visible(timeout=60000)
    check("upload reaches ready status in UI", True)

    # duplicate upload is rejected with a reason
    page.set_input_files("#file-input", "tests/e2e/upload_test.txt")
    expect(page.get_by_text("Duplicate of", exact=False).first).to_be_visible(timeout=10000)
    check("duplicate upload shows rejection reason", True)

    # 2. Search and open context
    page.goto(f"{BASE}/search", wait_until="networkidle")
    page.get_by_label("Search query").fill("forklift batteries charged before shift")
    page.get_by_role("button", name=re.compile("Search")).last.click()
    expect(page.get_by_text("upload_test.txt").first).to_be_visible(timeout=10000)
    check("search returns the uploaded document", True)
    page.get_by_role("button", name="Open full context →").first.click()
    expect(page.get_by_role("dialog")).to_be_visible(timeout=5000)
    expect(page.get_by_text("Cited")).to_be_visible(timeout=5000)
    check("search result opens preview with cited chunk", True)
    page.keyboard.press("Escape")

    # 3. Chat answer for the new document
    page.goto(f"{BASE}/chat", wait_until="networkidle")
    page.get_by_role("button", name="New conversation", exact=True).click()
    page.get_by_label("Message").fill("How long must forklift batteries be charged before a shift?")
    page.get_by_label("Message").press("Enter")
    expect(page.get_by_text("8 hours", exact=False).first).to_be_visible(timeout=15000)
    check("chat answers from the uploaded document", True)

    # 4. Analytics: add evaluation case, run evaluation, range toggle
    page.goto(f"{BASE}/analytics", wait_until="networkidle")
    page.get_by_role("button", name="7 days").click()
    page.wait_for_timeout(800)
    page.get_by_label("Test question").fill("How long should forklift batteries be charged?")
    page.get_by_label("Expected source document").select_option(label="upload_test.txt")
    page.get_by_role("button", name="Add case").click()
    expect(page.get_by_text("Expected source: upload_test.txt")).to_be_visible(timeout=10000)
    check("evaluation case saved with expected document", True)
    page.get_by_role("button", name="Run evaluation").click()
    expect(page.get_by_text("Hit rate", exact=True)).to_be_visible(timeout=15000)
    page.wait_for_timeout(500)
    hit_card = page.locator("div", has_text="Hit rate").last
    check("evaluation run completes and shows metrics", page.get_by_text("Mean reciprocal rank", exact=True).is_visible())
    print("   hit-rate card text:", hit_card.inner_text().replace("\n", " | ")[:80])

    # 5. Logs: processing event recorded and level filter works
    page.goto(f"{BASE}/logs", wait_until="networkidle")
    expect(page.get_by_text("Ready: 'upload_test.txt' indexed").first).to_be_visible(timeout=10000)
    check("processing log records the ingestion", True)
    page.get_by_role("button", name="error", exact=True).click()
    page.wait_for_timeout(800)
    check("error-level filter shows no info entries", page.get_by_text("Ready: 'upload_test.txt'").count() == 0)
    page.screenshot(path="tests/e2e/logs-final.png")

    # 6. Documents: delete the test document
    page.goto(f"{BASE}/documents", wait_until="networkidle")
    row = page.locator("tr", has_text="upload_test.txt")
    row.get_by_role("button", name="Delete").click()
    row.get_by_role("button", name="Confirm").click()
    expect(page.locator("tr", has_text="upload_test.txt")).to_have_count(0, timeout=10000)
    check("delete removes the document from the library", True)

    # 7. Dashboard and analytics still render after deletion
    page.goto(f"{BASE}/dashboard", wait_until="networkidle")
    page.wait_for_timeout(1500)
    page.screenshot(path="tests/e2e/dashboard-final.png")
    page.goto(f"{BASE}/analytics", wait_until="networkidle")
    page.wait_for_timeout(1500)
    page.screenshot(path="tests/e2e/analytics-final.png", full_page=True)
    check("analytics page renders after changes", page.get_by_text("Retrieval evaluation").is_visible())

    browser.close()

print("page errors:", page_errors or "none")
print("FAILURES:", problems or "none")
