(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(sendResponse);
            return true; // Keep message channel open
        } else if (request.action === 'init_area_capture') {
            initAreaCapture();
            sendResponse({status: 'ok'});
        }
    });

    function initAreaCapture() {
        const overlay = document.createElement('div');
        overlay.id = 'kit-area-selection-overlay';
        overlay.style.cssText = 'position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.3); z-index: 999999; cursor: crosshair;';

        const selection = document.createElement('div');
        selection.style.cssText = 'position: absolute; border: 2px dashed #fff; background: rgba(255,255,255,0.1); display: none;';
        overlay.appendChild(selection);

        let startX, startY;
        let isSelecting = false;

        const onMouseDown = (e) => {
            isSelecting = true;
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';
        };

        const onMouseMove = (e) => {
            if (!isSelecting) return;
            const currentX = e.clientX;
            const currentY = e.clientY;

            const width = Math.abs(currentX - startX);
            const height = Math.abs(currentY - startY);
            const left = Math.min(currentX, startX);
            const top = Math.min(currentY, startY);

            selection.style.width = width + 'px';
            selection.style.height = height + 'px';
            selection.style.left = left + 'px';
            selection.style.top = top + 'px';
        };

        const onMouseUp = async (e) => {
            if (!isSelecting) return;
            isSelecting = false;

            const rect = selection.getBoundingClientRect();
            if (rect.width < 5 || rect.height < 5) {
                document.body.removeChild(overlay);
                return;
            }

            overlay.style.display = 'none';

            // Scroll to the selection to ensure it's visible for capture
            window.scrollTo(window.scrollX + rect.left, window.scrollY + rect.top);
            await new Promise(r => setTimeout(r, 100)); // Wait for scroll

            const dpr = window.devicePixelRatio;

            chrome.runtime.sendMessage({
                action: 'capture_visible',
                format: 'png'
            }, (response) => {
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{
                        dataUrl: response.dataUrl,
                        x: 0,
                        y: 0
                    }],
                    totalWidth: rect.width,
                    totalHeight: rect.height,
                    devicePixelRatio: dpr,
                    crop: {
                        x: 0,
                        y: 0,
                        width: rect.width * dpr,
                        height: rect.height * dpr
                    },
                    url: window.location.href,
                    title: document.title
                });
                document.body.removeChild(overlay);
            });
        };

        overlay.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);

        document.body.appendChild(overlay);

        // Escape to cancel
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                if (document.body.contains(overlay)) {
                    document.body.removeChild(overlay);
                }
                window.removeEventListener('keydown', onKeyDown);
                window.removeEventListener('mousemove', onMouseMove);
                window.removeEventListener('mouseup', onMouseUp);
            }
        };
        window.addEventListener('keydown', onKeyDown);
    }

    async function startCapture(sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        // Hide scrollbars
        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        // Detect and hide sticky/fixed elements
        const stickyElements = [];
        const allElements = document.querySelectorAll('header, footer, nav, [class*="sticky"], [class*="fixed"], [id*="sticky"], [id*="fixed"]');

        allElements.forEach(el => {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                stickyElements.push({
                    element: el,
                    originalVisibility: el.style.visibility
                });
                el.style.visibility = 'hidden';
            }
        });

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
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
            // Restore sticky elements
            stickyElements.forEach(item => {
                item.element.style.visibility = item.originalVisibility;
            });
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
