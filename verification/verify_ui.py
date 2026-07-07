import asyncio
import os
from playwright.async_api import async_playwright

async def verify_ui():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()

        # Get absolute path for local files
        popup_path = 'file://' + os.path.abspath('html/popup.html')
        result_path = 'file://' + os.path.abspath('html/result.html')

        # Verify Popup
        print(f"Verifying Popup UI: {popup_path}")
        await page.goto(popup_path)
        await page.set_viewport_size({"width": 320, "height": 500})
        await page.screenshot(path='verification/popup_ui.png')

        # Verify Result Page
        print(f"Verifying Result UI: {result_path}")
        await page.goto(result_path)
        await page.set_viewport_size({"width": 1280, "height": 800})
        # Wait for loading to potentially finish (though it won't without data)
        await asyncio.sleep(1)
        await page.screenshot(path='verification/result_ui.png')

        await browser.close()
        print("Verification completed. Screenshots saved in verification/ directory.")

if __name__ == "__main__":
    asyncio.run(verify_ui())
