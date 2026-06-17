# Kit Screenshot - Features & Tech Stack

## Tech Stack
- **Language:** JavaScript (Vanilla ES6+)
- **Manifest Version:** 3
- **Payment Provider:** [ExtensionPay](https://extensionpay.com) (ID: `kit`)
- **Libraries:**
  - [jsPDF](https://github.com/parallax/jsPDF) for PDF generation
- **APIs:**
  - Chrome Extensions API (tabs, scripting, storage, captureVisibleTab)
  - Canvas API for image stitching and annotations

## Feature Tiers

### Free Features
- **Capture Visible Area:** Quick snapshot of what's currently on screen.
- **Capture Full Page:** Automatically scrolls and stitches the entire webpage.
- **Export to PNG:** High-quality PNG downloads.
- **Basic UI:** Simple and clean popup interface.

### Premium Features ($5/month)
- **Capture Selected Area:** Interactive tool to select and capture a specific part of the page.
- **Advanced Annotations:**
  - Draw arrows and shapes (rectangle, circle).
  - Add text notes.
  - Blur sensitive information.
  - Undo/Redo support.
- **Multi-format Export:**
  - Export to PDF (including multi-page support).
  - Export to JPG and WebP.
- **Smart Sticky Handling:** Automatically hides sticky/fixed elements during full-page capture to avoid duplicates.
- **Custom Filenames:** Use dynamic tags like `{title}`, `{url}`, `{date}`, `{time}`.
- **Ad-free experience:** No "Go Premium" prompts in the results page.

## Planned Improvements
- Dark mode support.
- Cloud storage integration (Google Drive, Dropbox).
- History of recent captures.
- Keyboard shortcuts.
