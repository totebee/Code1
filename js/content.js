(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium, sendResponse);
            return true; // Keep message channel open
        }
        if (request.action === 'start_selection_capture') {
            startSelectionCapture(sendResponse);
            return true;
        }
    });

    async function startCapture(isPremium, sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        // Pre-scroll to trigger lazy loading
        const totalHeight = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const viewportHeight = window.innerHeight;

        for (let i = 0; i < totalHeight; i += viewportHeight) {
            window.scrollTo(0, i);
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        window.scrollTo(0, 0);
        await new Promise(resolve => setTimeout(resolve, 200));

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportWidth = window.innerWidth;

        // Hide scrollbars
        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        // Handle sticky elements for premium users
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
                    el.style.visibility = 'hidden';
                }
            }
        }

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
            for (const item of stickyElements) {
                item.element.style.visibility = item.originalVisibility;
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

    function startSelectionCapture(sendResponse) {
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
        selection.style.position = 'absolute';
        selection.style.border = '2px solid #2563eb';
        selection.style.backgroundColor = 'rgba(37, 99, 235, 0.1)';
        selection.style.display = 'none';
        overlay.appendChild(selection);

        let startX, startY;
        let isDrawing = false;

        function onMouseDown(e) {
            isDrawing = true;
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';
        }

        function onMouseMove(e) {
            if (!isDrawing) return;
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
        }

        async function onMouseUp(e) {
            if (!isDrawing) return;
            isDrawing = false;

            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            // Wait a tiny bit for overlay to disappear
            await new Promise(resolve => setTimeout(resolve, 100));

            const response = await chrome.runtime.sendMessage({
                action: 'capture_visible'
            });

            if (response && response.dataUrl) {
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{
                        dataUrl: response.dataUrl,
                        x: 0,
                        y: 0,
                        crop: {
                            x: rect.left,
                            y: rect.top,
                            width: rect.width,
                            height: rect.height
                        }
                    }],
                    totalWidth: rect.width,
                    totalHeight: rect.height,
                    devicePixelRatio: window.devicePixelRatio,
                    isSelection: true
                });
            }
            sendResponse({status: 'done'});
        }

        overlay.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);

        document.body.appendChild(overlay);
    }
})();
