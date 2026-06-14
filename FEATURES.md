# Kit Screenshot Features & Tech Stack

## Features

### Free Tier
- **Full Page Capture**: Capture the entire webpage from top to bottom.
- **Visible Area Capture**: Capture only what is currently visible in the viewport.
- **PNG Export**: High-quality PNG downloads.
- **History**: Basic history of recent captures (stored locally).

### Premium Tier (/month via ExtensionPay)
- **Selected Area Capture**: Drag and select a specific part of the page to capture.
- **PDF Export**: Download screenshots as multi-page PDFs.
- **Annotations**:
    - **Shapes**: Arrows, rectangles, and circles.
    - **Text**: Add notes directly on the screenshot.
    - **Blur**: Mask sensitive information.
- **Smart Sticky Handling**: Automatically detects and hides sticky headers/footers for a clean full-page capture.
- **Additional Formats**: Export to JPG and WebP.
- **Custom Filenames**: Use tags like {title}, {url}, {date} to automatically name your files.

## Tech Stack
- **Manifest V3**: Latest Chrome Extension standards for security and performance.
- **ExtensionPay**: Seamless and secure payment processing.
- **jsPDF**: Robust library for generating professional PDFs.
- **HTML5 Canvas**: Core technology for image stitching and annotation suite.
- **Vanilla JavaScript**: Lightweight and fast execution without heavy frameworks.
- **Modern CSS**: Clean, responsive UI for both popup and result pages.
