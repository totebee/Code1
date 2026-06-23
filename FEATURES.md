# Kit Screenshot - Features & Tech Stack

## Tech Stack
- **Manifest Version**: 3
- **Language**: Vanilla JavaScript, HTML5, CSS3
- **Payment System**: [ExtensionPay](https://extensionpay.com) (ID: `kit`)
- **Libraries**:
    - `jspdf`: For PDF generation.
- **APIs Used**:
    - `chrome.tabs`, `chrome.scripting`, `chrome.storage`, `chrome.runtime`.

## Feature List

### Free Tier
- **Full Page Capture**: Scroll and stitch the entire webpage.
- **Visible Area Capture**: Capture exactly what you see.
- **Download as PNG**: High-quality PNG export.
- **Basic UI**: Clean and easy-to-use interface.

### Premium Tier ($5/month)
- **Selected Area Capture**: Interactive tool to capture specific parts of a page.
- **Advanced Annotations**:
    - Text: Add notes directly to screenshots.
    - Shapes: Rectangles and Arrows.
    - Blur: Hide sensitive information.
- **Multiple Export Formats**: Export to PDF, JPG, and WebP.
- **Custom Filenames**: Use tags like `{title}`, `{url}`, `{date}`, `{time}` to auto-name your files.
- **Sticky Element Handling**: Intelligent removal of sticky headers/footers during full-page capture.
- **Capture History**: Access your last 10 screenshots (stored locally).
- **Priority Support**: Directly within the extension.

## Planned Improvements
- Optimization of canvas stitching for very long pages.
- Dark mode support for the popup and result pages.
- Keyboard shortcuts for quick captures.
