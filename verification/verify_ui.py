import os
from playwright.sync_api import sync_playwright

def run_verification():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            record_video_dir="/home/jules/verification/videos"
        )
        page = context.new_page()

        # 1. Verify Popup UI
        popup_path = f"file://{os.getcwd()}/html/popup.html"
        page.goto(popup_path)
        page.wait_for_timeout(1000)
        page.screenshot(path="/home/jules/verification/screenshots/popup_initial.png")

        # 2. Verify Result UI (Editor)
        result_path = f"file://{os.getcwd()}/html/result.html"
        page.goto(result_path)
        page.wait_for_timeout(1000)
        page.screenshot(path="/home/jules/verification/screenshots/result_initial.png")

        # Click History to see sidebar
        page.click("#historyBtn")
        page.wait_for_timeout(500)
        page.screenshot(path="/home/jules/verification/screenshots/result_history.png")

        context.close()
        browser.close()

if __name__ == "__main__":
    run_verification()
