from playwright.sync_api import sync_playwright
import os

def run_cuj(page):
    # Get absolute path to html files
    popup_path = "file://" + os.path.abspath("html/popup.html")
    result_path = "file://" + os.path.abspath("html/result.html")

    # 1. Verify Popup
    print(f"Navigating to popup: {popup_path}")
    page.goto(popup_path)
    page.wait_for_timeout(1000)
    page.screenshot(path="/home/jules/verification/screenshots/popup_initial.png")

    # 2. Verify Result Page (Editor)
    print(f"Navigating to result: {result_path}")
    page.goto(result_path)
    page.wait_for_timeout(1000)

    # Force show the editor container for screenshot
    page.evaluate("document.getElementById('loading').classList.add('hidden'); document.getElementById('editorContainer').classList.remove('hidden');")
    page.wait_for_timeout(500)
    page.screenshot(path="/home/jules/verification/screenshots/editor_ui.png")

    # 3. Open Settings Modal
    page.evaluate("document.getElementById('settingsModal').classList.remove('hidden');")
    page.wait_for_timeout(500)
    page.screenshot(path="/home/jules/verification/screenshots/settings_modal.png")

if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            record_video_dir="/home/jules/verification/videos",
            viewport={'width': 1280, 'height': 800}
        )
        page = context.new_page()
        try:
            run_cuj(page)
        finally:
            context.close()
            browser.close()
