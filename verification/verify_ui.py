import os
from playwright.sync_api import sync_playwright

def run_verify_ui(page):
    # Get absolute path to html files
    popup_path = "file://" + os.path.abspath("html/popup.html")
    result_path = "file://" + os.path.abspath("html/result.html")

    # Verify Popup UI
    page.goto(popup_path)
    page.wait_for_timeout(1000)
    page.screenshot(path="/home/jules/verification/screenshots/popup_ui.png")

    # Verify Result UI
    page.goto(result_path)
    page.wait_for_timeout(1000)
    page.screenshot(path="/home/jules/verification/screenshots/result_ui.png")

    # Mock paid user state by adding class to body (since ExtPay won't work in local file)
    page.evaluate("document.body.classList.add('paid')")
    # Also manually trigger some premium UI updates that normally happen in js
    page.evaluate("""
        document.querySelectorAll('.premium-btn').forEach(btn => {
            btn.textContent = btn.textContent.replace('(PRO)', '').trim();
            btn.style.borderColor = '#10b981';
            btn.style.color = '#10b981';
        });
        document.getElementById('historySidebar').classList.remove('hidden');
    """)
    page.wait_for_timeout(1000)
    page.screenshot(path="/home/jules/verification/screenshots/result_ui_paid.png")

if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(
            record_video_dir="/home/jules/verification/videos"
        )
        page = context.new_page()
        try:
            run_verify_ui(page)
        finally:
            context.close()
            browser.close()
