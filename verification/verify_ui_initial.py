import os
from playwright.sync_api import sync_playwright

def run_verification():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={'width': 1280, 'height': 800})
        page = context.new_page()

        # Verify Popup UI
        popup_path = f"file://{os.getcwd()}/html/popup.html"
        page.goto(popup_path)
        page.wait_for_timeout(1000)
        page.screenshot(path="/home/jules/verification/screenshots/popup_ui.png")
        print("Popup screenshot saved.")

        # Verify Result UI
        result_path = f"file://{os.getcwd()}/html/result.html"
        page.goto(result_path)
        page.wait_for_timeout(1000)
        page.screenshot(path="/home/jules/verification/screenshots/result_ui.png")
        print("Result screenshot saved.")

        context.close()
        browser.close()

if __name__ == "__main__":
    run_verification()
