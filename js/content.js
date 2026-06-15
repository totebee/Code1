(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium, sendResponse);
            return true; // Keep message channel open
        }
        if (request.action === 'start_selection') {
            startAreaSelection(sendResponse);
            return true;
        }
    });

    function getStickyElements() {
        const selectors = [
            'header', 'footer', 'nav',
            '[class*="sticky"]', '[class*="fixed"]',
            '[id*="sticky"]', '[id*="fixed"]'
        ];
        const elements = [];
        selectors.forEach(selector => {
            document.querySelectorAll(selector).forEach(el => {
                const style = window.getComputedStyle(el);
                if (style.position === 'fixed' || style.position === 'sticky') {
                    elements.push({el, originalVisibility: el.style.visibility});
                }
            });
        });
        return elements;
    }

    async function startCapture(isPremium, sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        let height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        // Hide scrollbars
        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        let stickyElements = [];
        if (isPremium) {
            stickyElements = getStickyElements();
            stickyElements.forEach(item => item.el.style.visibility = 'hidden');
        }

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                // Wait for any lazy-loaded content or animations
                await new Promise(resolve => setTimeout(resolve, 250));

                // Re-check height in case it changed due to lazy loading
                height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);

                const response = await chrome.runtime.sendMessage({
                    action: 'capture_visible',
                    scrollX: window.scrollX,
                    scrollY: window.scrollY,
                    width: viewportWidth,
                    height: viewportHeight,
                    totalWidth: width,
                    totalHeight: height,
                    devicePixelRatio: window.devicePixelRatio
                });

                if (response && response.dataUrl) {
                    captures.push({
                        dataUrl: response.dataUrl,
                        x: window.scrollX,
                        y: window.scrollY
                    });
                }

                currentScroll += viewportHeight;
                if (currentScroll >= height && currentScroll - viewportHeight < height - 1) {
                    currentScroll = height - viewportHeight;
                    if (currentScroll < 0) currentScroll = 0;
                    if (captures.some(c => c.y === currentScroll)) break;
                } else if (currentScroll >= height) {
                    break;
                }
            }
        } catch (error) {
            console.error('Capture failed:', error);
        } finally {
            document.documentElement.style.overflow = originalOverflow;
            if (isPremium) {
                stickyElements.forEach(item => item.el.style.visibility = item.originalVisibility);
            }
        }

        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: captures,
            totalWidth: width,
            totalHeight: height,
            devicePixelRatio: window.devicePixelRatio,
            pageTitle: document.title,
            pageUrl: window.location.href
        });

        sendResponse({status: 'done'});
    }

    function startAreaSelection(sendResponse) {
        const overlay = document.createElement('div');
        overlay.id = 'kit-selection-overlay';
        Object.assign(overlay.style, {
            position: 'fixed',
            top: '0',
            left: '0',
            width: '100vw',
            height: '100vh',
            background: 'rgba(0,0,0,0.3)',
            zIndex: '2147483647',
            cursor: 'crosshair'
        });

        const selectionBox = document.createElement('div');
        Object.assign(selectionBox.style, {
            position: 'absolute',
            border: '2px dashed white',
            background: 'rgba(255,255,255,0.1)',
            display: 'none'
        });
        overlay.appendChild(selectionBox);
        document.body.appendChild(overlay);

        let startX, startY;
        let isSelecting = false;

        overlay.addEventListener('mousedown', (e) => {
            isSelecting = true;
            startX = e.clientX;
            startY = e.clientY;
            selectionBox.style.left = startX + 'px';
            selectionBox.style.top = startY + 'px';
            selectionBox.style.width = '0px';
            selectionBox.style.height = '0px';
            selectionBox.style.display = 'block';
        });

        overlay.addEventListener('mousemove', (e) => {
            if (!isSelecting) return;
            const currentX = e.clientX;
            const currentY = e.clientY;

            const left = Math.min(startX, currentX);
            const top = Math.min(startY, currentY);
            const width = Math.abs(currentX - startX);
            const height = Math.abs(currentY - startY);

            selectionBox.style.left = left + 'px';
            selectionBox.style.top = top + 'px';
            selectionBox.style.width = width + 'px';
            selectionBox.style.height = height + 'px';
        });

        overlay.addEventListener('mouseup', async (e) => {
            isSelecting = false;
            const rect = selectionBox.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            // Capture visible area and then crop
            const response = await chrome.runtime.sendMessage({ action: 'capture_visible' });

            chrome.runtime.sendMessage({
                action: 'show_result',
                captures: [{
                    dataUrl: response.dataUrl,
                    x: 0,
                    y: 0
                }],
                totalWidth: window.innerWidth,
                totalHeight: window.innerHeight,
                devicePixelRatio: window.devicePixelRatio,
                crop: {
                    x: rect.left,
                    y: rect.top,
                    width: rect.width,
                    height: rect.height
                },
                pageTitle: document.title,
                pageUrl: window.location.href
            });

            sendResponse({status: 'done'});
        });
    }
})();
