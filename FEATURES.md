# Kit Screenshot Features & Tech Stack

## Tech Stack
- **Manifest Version:** 3
- **Core:** JavaScript (ES6+), HTML5, CSS3
- **Payment Processing:** ExtensionPay (Extension ID: `kit`)
- **Image Processing:** HTML5 Canvas API
- **PDF Generation:** jsPDF
- **Storage:** Chrome Storage API

## Features

### Free Tier
- **Full Page Capture:** Scroll and stitch the entire webpage.
- **Visible Area Capture:** Capture only the current viewport.
- **PNG Export:** Standard high-quality image download.
- **Capture History:** (In-memory) access to the latest capture.

### Premium Tier ($5/month)
- **Selected Area Capture:** Drag-and-drop to capture a specific region.
- **Advanced Annotations:**
  - Shapes (Rectangles, Circles)
  - Arrows and Lines
  - Text Tool
  - **Blur Tool:** Obfuscate sensitive data.
- **Pro Exports:**
  - PDF (Multi-page optimized)
  - JPG (With quality control)
  - WebP
- **Smart Stitching:** Option to remove sticky headers/footers during full-page capture.
- **Custom Filenames:** Support for tags: `{title}`, `{url}`, `{date}`, `{time}`.
- **Premium UI:** Ad-free, clean workspace for professional use.
