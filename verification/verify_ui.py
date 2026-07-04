from playwright.sync_api import sync_playwright
import os

def verify_ui():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={'width': 1280, 'height': 800})
        page = context.new_page()

        # Define paths
        base_path = os.getcwd()
        popup_path = f"file://{base_path}/html/popup.html"
        result_path = f"file://{base_path}/html/result.html"

        # Verify Popup
        print(f"Verifying popup: {popup_path}")
        page.goto(popup_path)
        page.wait_for_timeout(1000)
        page.screenshot(path="verification/popup_initial.png")

        # Verify Result Page
        print(f"Verifying result page: {result_path}")
        page.goto(result_path)
        page.wait_for_timeout(1000)
        page.screenshot(path="verification/result_initial.png")

        browser.close()

if __name__ == "__main__":
    verify_ui()
