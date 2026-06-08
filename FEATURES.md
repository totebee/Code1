# Kit Screenshot - Features & Tech Stack

## Features

### Free Tier
- **Visible Area Capture**: Instantly capture what's currently on your screen.
- **Full Page Capture**: Automatically scroll and stitch the entire webpage into one high-quality PNG.
- **Fast Processing**: Efficient stitching algorithm for quick results.

### Premium Tier ($5/month via ExtensionPay)
- **Selected Area Capture**: Drag to select exactly what you want to capture.
- **Professional Annotations**:
  - **Arrow Tool**: Point out important details.
  - **Box Tool**: Highlight sections of the screenshot.
  - **Text Tool**: Add comments and notes directly.
  - **Blur Tool**: Securely hide sensitive information before sharing.
- **Advanced Export Formats**:
  - **PDF**: Multi-page PDF support with smart splitting.
  - **JPG**: High-quality compressed images.
  - **WebP**: Modern, highly efficient web image format.
- **Custom Filenames**: Organize your captures with dynamic tags like `{title}`, `{url}`, and `{date}`.
- **Sticky Element Handling**: Advanced detection and suppression of sticky headers/footers during full-page captures to ensure a clean, seamless result.
- **Undo/Redo System**: Full history of your edits for a perfect workflow.

## Tech Stack

- **Chrome Extension API (Manifest V3)**: Leveraging the latest browser extension standards for security and performance.
- **Vanilla JavaScript**: Lightweight and fast execution without heavy framework overhead.
- **HTML5 Canvas API**: Powering the high-performance image stitching, cropping, and annotation engine.
- **ExtensionPay**: Integrated secure payment processing for seamless premium upgrades.
- **jsPDF (v2.5.1)**: Industry-standard library for generating high-quality PDFs client-side.
- **CSS3 Modern Layouts**: Responsive and clean user interface using Flexbox and Grid.
