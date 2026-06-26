# Kit Screenshot - Feature Specifications

## Overview
Kit Screenshot is a professional-grade Chrome extension for capturing, annotating, and exporting web pages. It aims to compete with established tools like GoFullPage by offering a robust free tier and advanced premium features.

## Tech Stack
- **Language:** JavaScript (ES6+), HTML5, CSS3
- **APIs:** Chrome Extension Manifest V3 (tabs, scripting, storage, captureVisibleTab)
- **Libraries:**
  - `ExtPay.js`: For monetization and subscription management.
  - `jsPDF`: For high-quality PDF generation.
- **Backend:** ExtensionPay.com for payment processing.

## Subscription Model
- **Price:** $5 USD / month
- **Extension ID:** `kit`

### Free Tier Features
- **Full Page Capture:** Automatically scrolls and stitches the entire webpage.
- **Visible Area Capture:** Quickly capture what's currently on screen.
- **High-Quality PNG Export:** Download captures as pixel-perfect PNG images.
- **Unlimited Captures:** No daily or monthly limits on basic screenshots.

### Premium Tier Features (PRO)
- **Selected Area Capture:** Interactive UI to drag and capture a specific region.
- **Advanced Exports:** Export to PDF, JPG, and WebP formats.
- **Annotation Suite:**
  - **Text:** Add notes and labels to screenshots.
  - **Blur:** Mask sensitive information (PII).
  - **Shapes:** Rectangle, Highlight, and Arrows for emphasis.
  - **Undo/Redo:** Full history of edits during the session.
- **Custom Filenames:** Use dynamic tags like `{title}`, `{url}`, `{date}`, and `{time}`.
- **Capture History:** Quick access to the last 10 screenshots metadata.
- **Sticky Element Handling:** Intelligent detection and hiding of fixed/sticky headers/footers during capture to prevent ghosting.
- **Multi-page PDF:** Smart splitting of long screenshots into multiple A4 pages.

## Architecture
- **Background Service Worker:** Manages state, storage, and cross-component messaging.
- **Content Scripts:** Handles page scrolling, sticky element manipulation, and area selection UI.
- **Result Page:** A dedicated workspace for viewing, editing, and exporting captures using a dual-canvas approach.
- **Popup UI:** Clean, modern interface for triggering actions and managing subscriptions.
