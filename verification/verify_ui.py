import asyncio
from playwright.async_api import async_playwright
import os

async def verify_ui():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()

        # Verify Popup
        popup_path = f"file://{os.getcwd()}/html/popup.html"
        await page.goto(popup_path)
        await page.wait_for_selector('header h1')
        await page.screenshot(path="verification/popup_ui.png")
        print("Popup UI verified and screenshot saved.")

        # Verify Result Page
        result_path = f"file://{os.getcwd()}/html/result.html"
        await page.goto(result_path)
        await page.wait_for_selector('.logo span')
        await page.screenshot(path="verification/result_ui.png")
        print("Result UI verified and screenshot saved.")

        await browser.close()

if __name__ == "__main__":
    asyncio.run(verify_ui())
