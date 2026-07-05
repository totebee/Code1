import os
from playwright.sync_api import sync_playwright

def verify_ui():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # Verify Popup
        page = browser.new_page()
        popup_path = f"file://{os.getcwd()}/html/popup.html"
        page.goto(popup_path)
        page.wait_for_selector('h1')
        page.screenshot(path="verification/popup_screenshot.png")
        print(f"Popup screenshot saved: {page.title()}")

        # Verify Result Page
        page_res = browser.new_page()
        result_path = f"file://{os.getcwd()}/html/result.html"
        page_res.goto(result_path)
        page_res.wait_for_selector('.logo')
        page_res.screenshot(path="verification/result_screenshot.png")
        print(f"Result screenshot saved: {page_res.title()}")

        browser.close()

if __name__ == "__main__":
    if not os.path.exists('verification'):
        os.makedirs('verification')
    verify_ui()
