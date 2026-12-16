from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=["--no-sandbox"])
    pg = b.new_page()
    bad = []
    pg.on("response", lambda r: bad.append((r.status, r.url)) if r.status >= 400 else None)
    for route in ["/dashboard", "/documents", "/search", "/chat", "/analytics", "/logs"]:
        pg.goto("http://localhost:3000" + route, wait_until="networkidle")
    print(bad or "no 4xx/5xx responses")
    b.close()
