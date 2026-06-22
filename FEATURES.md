# Kit Screenshot - Features & Tech Stack

## Tech Stack
- **Manifest Version:** Chrome Extension MV3
- **Frontend:** Vanilla JavaScript, HTML5, CSS3 (Modern Flexbox/Grid)
- **Library:** `jspdf` for PDF generation, `ExtPay.js` for monetization.
- **Backend:** Chrome Extension Background Service Worker.
- **Monetization:** [ExtensionPay](https://extensionpay.com) (ID: `kit`, $5/month subscription).

## Features

### Free Tier
- **Unlimited Full Page Capture:** Capture the entire length of any webpage.
- **Visible Area Capture:** Quickly capture what's currently on your screen.
- **PNG Export:** Download your screenshots in high-quality PNG format.
- **Standard Filenaming:** Automatic timestamped filenames.

### Premium Tier ($5/month)
- **Selected Area Capture:** Drag and select a specific part of the page to capture.
- **Annotation Suite:**
  - **Arrow:** Point out specific elements.
  - **Rectangle:** Frame important areas.
  - **Text:** Add comments and notes directly on the image.
  - **Blur:** Mask sensitive information (PII).
- **Advanced Export Options:**
  - **PDF Export:** Smart multi-page PDF generation.
  - **JPG/WebP Export:** Choice of formats and quality.
- **Custom Filenames:** Use tags like `{title}`, `{url}`, `{date}`, and `{time}`.
- **Sticky Element Handling:** Automatically hides sticky headers and footers for a seamless stitched full-page image.
- **Capture History:** View and re-download your last 10 captures.
- **Priority Support.**

## Roadmap
1. Modernize UI with a professional blue/gray theme.
2. Implement draggable selection for area capture.
3. Build the canvas-based annotation toolset.
4. Integrate history management using `chrome.storage.local`.
