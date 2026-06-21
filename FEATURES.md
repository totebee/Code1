# Kit Screenshot Features & Tech Stack

Kit Screenshot is a professional-grade Chrome Extension designed for high-quality web captures, offering a robust set of tools for both casual users and professionals.

## 🌟 Feature Tiers

### 🆓 Free Tier
- **Visible Area Capture**: Instantly capture what you see on your screen.
- **Full Page Capture**: Scroll-and-stitch technology to capture entire web pages.
- **PNG Export**: High-quality lossless image format.
- **Basic History**: Quick access to your recent captures.

### 💎 Premium Tier ($5/month via ExtensionPay)
- **Selected Area Capture**: Interactive UI to select and capture specific parts of a page.
- **Professional Annotation Suite**:
    - **Arrows & Rectangles**: Highlight important sections.
    - **Text Annotations**: Add notes directly to your screenshots.
    - **Blur Tool**: Redact sensitive information with professional blurring.
    - **Undo/Redo**: Full history of your edits with keyboard shortcuts.
- **Advanced Export Options**:
    - **PDF Export**: Multi-page PDF generation with smart splitting.
    - **JPG/WebP**: Optimized formats for smaller file sizes.
- **Custom Filenames**: Support for dynamic tags like `{title}`, `{url}`, `{date}`, and `{time}`.
- **Sticky Element Handling**: Automatically identifies and hides sticky/fixed elements during full-page capture to avoid duplicates.
- **Priority Stitching**: Optimized for high-resolution displays.

## 🛠 Tech Stack

- **Manifest V3**: Built on the latest Chrome Extension architecture for security and performance.
- **ExtensionPay**: Secure payment integration for subscription management.
- **jsPDF**: Client-side PDF generation.
- **Dual-Canvas Architecture**: Separate layers for screenshot data and annotations to preserve quality during editing.
- **Chrome Storage API**: Stable persistence for large image data and capture history.
- **Vanilla JavaScript & CSS**: Lean and fast, ensuring minimal overhead on your browser.

## 🏗 Architectural Patterns

- **Scroll-and-Stitch Capture**: Orchestrated by `content.js` to handle dynamic page heights and lazy loading.
- **Message-Based Communication**: Robust signaling between the popup, background service worker, and content scripts.
- **Annotation State Management**: Stack-based Undo/Redo system for a seamless editing experience.
- **Coordinate Normalization**: Ensures annotations remain accurate across different screen resolutions and zoom levels.
