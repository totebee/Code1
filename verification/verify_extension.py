import asyncio
from playwright.async_api import async_playwright
import os

async def verify_extension_ui():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()

        # Verify Popup
        popup_path = f"file://{os.getcwd()}/html/popup.html"
        await page.goto(popup_path)
        await page.set_viewport_size({"width": 320, "height": 450})
        await page.screenshot(path="verification/popup_screenshot.png")
        print(f"Captured popup screenshot at verification/popup_screenshot.png")

        # Verify Result Page
        result_path = f"file://{os.getcwd()}/html/result.html"
        await page.goto(result_path)
        await page.set_viewport_size({"width": 1280, "height": 800})
        await page.screenshot(path="verification/result_screenshot.png")
        print(f"Captured result page screenshot at verification/result_screenshot.png")

        await browser.close()

if __name__ == "__main__":
    asyncio.run(verify_extension_ui())
