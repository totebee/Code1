import os
from playwright.sync_api import sync_playwright

def run_verification():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={'width': 1280, 'height': 800})
        page = context.new_page()

        # Popup
        page.goto(f"file://{os.getcwd()}/html/popup.html")
        page.wait_for_timeout(1000)
        page.screenshot(path="/home/jules/verification/screenshots/final_popup.png")

        # Result (simulated)
        page.goto(f"file://{os.getcwd()}/html/result.html")
        page.wait_for_timeout(1000)
        # Mock some data if possible? Or just check layout
        page.screenshot(path="/home/jules/verification/screenshots/final_result_layout.png")

        context.close()
        browser.close()

if __name__ == "__main__":
    run_verification()
