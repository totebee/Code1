import asyncio
import os
from playwright.async_api import async_playwright

async def verify_ui():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(viewport={"width": 1280, "height": 800})
        page = await context.new_page()

        # Get absolute path for local files
        result_path = 'file://' + os.path.abspath('html/result.html')

        # Verify Result Page with History Sidebar Open
        print(f"Verifying Result UI with Sidebar: {result_path}")
        await page.goto(result_path)

        # Click History button to open sidebar
        await page.click('#toggleHistory')
        await asyncio.sleep(0.5)

        await page.screenshot(path='verification/result_ui_with_sidebar.png')

        # Verify Tool Selection
        await page.click('#toolRect')
        await asyncio.sleep(0.5)
        await page.screenshot(path='verification/result_ui_tool_selected.png')

        await browser.close()
        print("Verification completed. Screenshots saved in verification/ directory.")

if __name__ == "__main__":
    asyncio.run(verify_ui())
