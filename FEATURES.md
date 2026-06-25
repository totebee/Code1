# Kit Screenshot Features & Tech Stack

## Features

### Free Tier
- **Full Page Capture**: Automatically scroll and stitch the entire webpage into a single high-quality PNG image.
- **Visible Area Capture**: Instantly capture what's currently visible in your browser window.
- **High Resolution**: Supports Retina and high-DPI displays for crystal clear screenshots.
- **Fast Stitching**: Optimized canvas-based stitching for rapid results.

### Premium Tier ($5/mo)
- **Selected Area Capture**: Interactive tool to click and drag over the exact part of the page you want to capture.
- **Professional Annotation Suite**:
    - **Shapes**: Draw arrows and rectangles to highlight key areas.
    - **Text**: Add clear labels and comments directly to your screenshots.
    - **Blur Tool**: Sensitive information? Quickly blur out private data before sharing.
    - **Color Picker**: Customize annotations with a professional color palette.
    - **Undo/Redo**: Full state management for your edits.
- **Advanced Exports**:
    - **Multi-page PDF**: Export long screenshots into perfectly formatted multi-page PDFs.
    - **Custom Filenames**: Use dynamic tags like `{title}`, `{url}`, `{date}`, and `{time}` to automatically name your files.
- **Capture History**: Access your last 10 screenshots with one click, stored locally for privacy.
- **Sticky Element Handling**: Premium logic that intelligently handles sticky headers and floating elements during full-page capture for a seamless result.

## Tech Stack

- **Manifest V3**: Built on the latest Chrome Extension architecture for security, performance, and longevity.
- **ExtensionPay**: Secure, developer-friendly payment integration for subscriptions.
- **HTML5 Canvas API**: Used for high-performance image stitching, cropping, and the interactive annotation engine.
- **jsPDF**: Client-side library for generating complex PDF documents from canvas data.
- **Chrome Storage API**: Utilized for persistent storage of capture history and user settings.
- **Modern CSS**: Responsive layouts using Flexbox and Grid, with a professional UI inspired by modern design systems.
- **JavaScript (ES6+)**: Clean, modular code for robust functionality.
