# Kit Screenshot Features & Tech Stack

## Features

### Free Tier
- **Capture Full Page**: Automatically scroll and capture the entire webpage.
- **Capture Visible Area**: Instant screenshot of what's currently on your screen.
- **Download as PNG**: Save your screenshots as high-quality PNG images.
- **Basic History**: Keep track of your recent captures (up to 5 items).

### Premium Tier ($5/month)
- **Capture Selection**: Select a specific area of the page to capture.
- **PDF Export**: Save screenshots as multi-page PDF documents.
- **Advanced Annotation Suite**:
  - Draw shapes (Rectangles).
  - Add text notes.
  - Draw arrows for highlighting.
  - **Blur Tool**: Sensitive information masking.
- **Smart Capture**:
  - **Remove Sticky Elements**: Automatically hide fixed/sticky headers and footers during full-page capture for a cleaner result.
- **Custom Filenames**: Personalize your exports with dynamic tags.
- **Extended History**: Keep up to 20 recent captures.
- **Advanced Cropping**: Fine-tune your screenshot after capture.

## Tech Stack
- **Language**: Vanilla JavaScript (ES6+)
- **Styling**: CSS3 with modern Flexbox/Grid layouts and Custom Properties.
- **APIs**:
  - `chrome.tabs`: For capturing visible tabs and tab management.
  - `chrome.scripting`: For injecting capture logic into webpages.
  - `chrome.storage`: For persisting history and user settings.
  - `ExtensionPay`: Secure payment processing and subscription management.
- **Libraries**:
  - `jsPDF`: For generating PDF documents on the client side.
- **Architecture**: Manifest V3 Service Worker background script, content scripts for DOM interaction, and a dedicated results page for editing.
