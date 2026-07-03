import os
from playwright.sync_api import sync_playwright

def verify_ui():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={'width': 800, 'height': 600})
        page = context.new_page()

        # Absolute path to popup.html
        popup_path = os.path.abspath('html/popup.html')
        page.goto(f'file://{popup_path}')
        page.wait_for_timeout(1000)
        page.screenshot(path='verification/popup_ui.png')
        print("Popup UI screenshot saved.")

        # Absolute path to result.html
        result_path = os.path.abspath('html/result.html')
        # Simulate a result page with some dummy ID or just the page itself
        page.goto(f'file://{result_path}')
        page.wait_for_timeout(1000)
        page.screenshot(path='verification/result_ui.png')
        print("Result UI screenshot saved.")

        browser.close()

if __name__ == "__main__":
    verify_ui()
