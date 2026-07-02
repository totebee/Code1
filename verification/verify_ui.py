import asyncio
from playwright.async_api import async_playwright
import os

async def run():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()

        # Verify Popup UI
        popup_path = "file://" + os.path.abspath("html/popup.html")
        await page.goto(popup_path)
        await page.screenshot(path="verification/popup_ui.png")
        print("Popup UI screenshot saved.")

        # Verify Result UI
        result_path = "file://" + os.path.abspath("html/result.html")
        await page.goto(result_path)
        await page.screenshot(path="verification/result_ui.png")
        print("Result UI screenshot saved.")

        await browser.close()

if __name__ == "__main__":
    asyncio.run(run())
