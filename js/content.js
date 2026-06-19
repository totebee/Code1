(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium, sendResponse);
            return true; // Keep message channel open
        } else if (request.action === 'start_area_selection') {
            startAreaSelection(sendResponse);
            return true;
        }
    });

    function startAreaSelection(sendResponse) {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.3);z-index:999999;cursor:crosshair;';

        const selection = document.createElement('div');
        selection.style.cssText = 'position:absolute;border:2px dashed #fff;background:rgba(255,255,255,0.2);display:none;';
        overlay.appendChild(selection);
        document.body.appendChild(overlay);

        let startX, startY;
        let isSelecting = false;

        overlay.addEventListener('mousedown', (e) => {
            isSelecting = true;
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';
        });

        overlay.addEventListener('mousemove', (e) => {
            if (!isSelecting) return;
            const currentX = e.clientX;
            const currentY = e.clientY;

            const left = Math.min(startX, currentX);
            const top = Math.min(startY, currentY);
            const width = Math.abs(currentX - startX);
            const height = Math.abs(currentY - startY);

            selection.style.left = left + 'px';
            selection.style.top = top + 'px';
            selection.style.width = width + 'px';
            selection.style.height = height + 'px';
        });

        overlay.addEventListener('mouseup', async (e) => {
            if (!isSelecting) return;
            isSelecting = false;

            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            // Scroll to the selection to ensure it's in view
            window.scrollTo(0, window.scrollY + rect.top);

            // Give a moment for scroll to settle
            await new Promise(r => setTimeout(r, 150));

            const response = await chrome.runtime.sendMessage({
                action: 'capture_visible'
            });

            if (response && response.dataUrl) {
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
                        y: 0, // Since we scrolled to it
                        width: rect.width,
                        height: rect.height
                    }
                });
            }
            sendResponse({status: 'done'});
        });

        // ESC to cancel
        const handleEsc = (e) => {
            if (e.key === 'Escape') {
                document.body.removeChild(overlay);
                window.removeEventListener('keydown', handleEsc);
                sendResponse({status: 'cancelled'});
            }
        };
        window.addEventListener('keydown', handleEsc);
    }

    function getStickyElements() {
        const stickySelectors = [
            'header', 'footer', 'nav',
            '[class*="sticky"]', '[class*="fixed"]',
            '[id*="sticky"]', '[id*="fixed"]'
        ];
        const elements = [];
        stickySelectors.forEach(selector => {
            document.querySelectorAll(selector).forEach(el => {
                const style = window.getComputedStyle(el);
                if (style.position === 'fixed' || style.position === 'sticky') {
                    elements.push({
                        el: el,
                        originalVisibility: el.style.visibility
                    });
                }
            });
        });
        return elements;
    }

    async function startCapture(isPremium, sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        // Hide scrollbars
        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        let stickyElements = [];
        if (isPremium) {
            stickyElements = getStickyElements();
        }

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);

                // Hide sticky elements for all but the first frame if premium
                if (isPremium && currentScroll > 0) {
                    stickyElements.forEach(item => item.el.style.visibility = 'hidden');
                }

                // Wait for any lazy-loaded content or animations
                await new Promise(resolve => setTimeout(resolve, 200));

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
                    // Make sure we capture the very bottom even if it's less than a full viewport
                    currentScroll = height - viewportHeight;
                    if (currentScroll < 0) currentScroll = 0;

                    // If we already captured this, break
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
            devicePixelRatio: window.devicePixelRatio
        });

        sendResponse({status: 'done'});
    }
})();
