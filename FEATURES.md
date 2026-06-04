# Kit Screenshot - Feature Specification

## Tiers

### Free Tier
- **Full Page Capture**: Capture the entire scrollable area of any webpage.
- **Visible Capture**: Capture only what is currently visible in the browser window.
- **Export to PNG**: High-quality PNG downloads.
- **Basic Preview**: View your screenshot before saving.

### Premium Tier ($5/month)
- **Annotations**:
    - **Shapes**: Draw rectangles and circles to highlight areas.
    - **Arrows**: Point out specific elements.
    - **Text**: Add textual notes directly onto the screenshot.
    - **Blur**: Mask sensitive information (emails, passwords, etc.).
- **Selected Area Capture**: Drag and select a specific region of the page to capture.
- **Advanced Export Formats**:
    - **PDF**: Create multi-page PDF documents.
    - **JPG/WebP**: Optimized formats for different use cases.
- **Custom Filenames**: Use dynamic tags like `{title}`, `{url}`, `{date}` to automatically name your files.
- **Sticky Element Handling**: Advanced algorithm to prevent duplicate sticky headers and footers in full-page screenshots.
- **Ad-free Experience**: Clean interface focused on productivity.

## Tech Stack
- **Manifest V3**: Latest Chrome Extension standards for security and performance.
- **ExtensionPay**: Secure payment processing and subscription management.
- **jsPDF**: Client-side PDF generation.
- **HTML5 Canvas**: For stitching screenshots and annotation engine.
- **Vanilla JavaScript**: Lightweight and fast, no heavy frameworks.
