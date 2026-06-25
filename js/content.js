(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium, sendResponse);
            return true; // Keep message channel open
        }
        if (request.action === 'select_area') {
            startAreaSelection(sendResponse);
            return true;
        }
    });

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

        // Premium feature: Handle sticky elements
        const stickyElements = [];
        if (isPremium) {
            const allElements = document.querySelectorAll('*');
            for (const el of allElements) {
                const style = window.getComputedStyle(el);
                if (style.position === 'fixed' || style.position === 'sticky') {
                    stickyElements.push({
                        element: el,
                        originalVisibility: el.style.visibility
                    });
                }
            }
        }

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);

                // Premium: hide sticky elements during scroll to avoid duplication
                if (isPremium && currentScroll > 0) {
                    for (const {element} of stickyElements) {
                        element.style.visibility = 'hidden';
                    }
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

                // Restore sticky for next capture if needed, but usually we only want them on the first part
                // Or we can just leave them hidden until the end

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
                for (const {element, originalVisibility} of stickyElements) {
                    element.style.visibility = originalVisibility;
                }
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

    function startAreaSelection(sendResponse) {
        const overlay = document.createElement('div');
        overlay.style.position = 'fixed';
        overlay.style.top = '0';
        overlay.style.left = '0';
        overlay.style.width = '100%';
        overlay.style.height = '100%';
        overlay.style.backgroundColor = 'rgba(0,0,0,0.3)';
        overlay.style.zIndex = '999999';
        overlay.style.cursor = 'crosshair';

        const selection = document.createElement('div');
        selection.style.border = '2px dashed white';
        selection.style.position = 'absolute';
        selection.style.backgroundColor = 'rgba(255,255,255,0.1)';
        selection.style.display = 'none';

        overlay.appendChild(selection);
        document.body.appendChild(overlay);

        let startX, startY;

        overlay.onmousedown = (e) => {
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';
        };

        overlay.onmousemove = (e) => {
            if (e.buttons !== 1) return;
            const currentX = e.clientX;
            const currentY = e.clientY;

            const width = Math.abs(currentX - startX);
            const height = Math.abs(currentY - startY);
            const left = Math.min(startX, currentX);
            const top = Math.min(startY, currentY);

            selection.style.width = width + 'px';
            selection.style.height = height + 'px';
            selection.style.left = left + 'px';
            selection.style.top = top + 'px';
        };

        overlay.onmouseup = async (e) => {
            const endX = e.clientX;
            const endY = e.clientY;

            const rect = {
                x: Math.min(startX, endX),
                y: Math.min(startY, endY),
                width: Math.abs(startX - endX),
                height: Math.abs(startY - endY)
            };

            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            // Scroll to the area to make sure it's visible if it was larger than viewport
            // but for simplicity we assume it's within viewport for now as it's 'fixed' overlay

            const response = await chrome.runtime.sendMessage({
                action: 'capture_visible',
                devicePixelRatio: window.devicePixelRatio
            });

            if (response && response.dataUrl) {
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{
                        dataUrl: response.dataUrl,
                        x: 0,
                        y: 0
                    }],
                    crop: rect,
                    totalWidth: window.innerWidth,
                    totalHeight: window.innerHeight,
                    devicePixelRatio: window.devicePixelRatio
                });
            }
            sendResponse({status: 'done'});
        };
    }
})();
