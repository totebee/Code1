(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium, sendResponse);
            return true;
        } else if (request.action === 'capture_visible_area') {
            captureVisibleArea(sendResponse);
            return true;
        } else if (request.action === 'start_selection_capture') {
            startSelectionCapture(sendResponse);
            return true;
        }
    });

    async function captureVisibleArea(sendResponse) {
        const width = window.innerWidth;
        const height = window.innerHeight;

        const response = await chrome.runtime.sendMessage({
            action: 'capture_visible',
            scrollX: window.scrollX,
            scrollY: window.scrollY,
            width: width,
            height: height,
            totalWidth: width,
            totalHeight: height,
            devicePixelRatio: window.devicePixelRatio,
            title: document.title,
            url: window.location.href
        });

        if (response && response.dataUrl) {
            chrome.runtime.sendMessage({
                action: 'show_result',
                captures: [{
                    dataUrl: response.dataUrl,
                    x: 0,
                    y: 0
                }],
                totalWidth: width,
                totalHeight: height,
                devicePixelRatio: window.devicePixelRatio,
                title: document.title,
                url: window.location.href
            });
        }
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
        selection.style.border = '2px dashed #fff';
        selection.style.position = 'absolute';
        selection.style.backgroundColor = 'rgba(255,255,255,0.1)';
        overlay.appendChild(selection);

        let startX, startY;

        const onMouseDown = (e) => {
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';

            overlay.addEventListener('mousemove', onMouseMove);
            overlay.addEventListener('mouseup', onMouseUp);
        };

        const onMouseMove = (e) => {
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

        const onMouseUp = async (e) => {
            overlay.removeEventListener('mousemove', onMouseMove);
            overlay.removeEventListener('mouseup', onMouseUp);

            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            // Scroll to the selection to make sure it's visible if needed,
            // but for simple visible area selection we just capture what we see.
            // Actually, we want to capture exactly this area.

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
                    totalWidth: window.innerWidth,
                    totalHeight: window.innerHeight,
                    devicePixelRatio: window.devicePixelRatio,
                    crop: {
                        x: rect.left,
                        y: rect.top,
                        width: rect.width,
                        height: rect.height
                    },
                    title: document.title,
                    url: window.location.href
                });
            }
            sendResponse({status: 'done'});
        };

        overlay.addEventListener('mousedown', onMouseDown);
        document.body.appendChild(overlay);

        // Escape to cancel
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                if (document.body.contains(overlay)) {
                    document.body.removeChild(overlay);
                }
                window.removeEventListener('keydown', onKeyDown);
                sendResponse({status: 'cancelled'});
            }
        };
        window.addEventListener('keydown', onKeyDown);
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

        // Sticky element handling for Premium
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

                // For sticky elements, we only want them in the first capture (or not at all if they overlap poorly)
                // Commercial tools often hide them after the first shot or try to stitch them.
                // We'll hide them during the middle shots.
                if (isPremium && currentScroll > 0) {
                    for (const item of stickyElements) {
                        item.element.style.visibility = 'hidden';
                    }
                }

                // Wait for any lazy-loaded content or animations
                await new Promise(resolve => setTimeout(resolve, 250));

                const response = await chrome.runtime.sendMessage({
                    action: 'capture_visible',
                });

                if (response && response.dataUrl) {
                    captures.push({
                        dataUrl: response.dataUrl,
                        x: window.scrollX,
                        y: window.scrollY
                    });
                }

                // Restore visibility for a moment if needed, but usually we keep them hidden until the end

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
                for (const item of stickyElements) {
                    item.element.style.visibility = item.originalVisibility;
                }
            }
        }

        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: captures,
            totalWidth: width,
            totalHeight: height,
            devicePixelRatio: window.devicePixelRatio,
            title: document.title,
            url: window.location.href
        });

        sendResponse({status: 'done'});
    }
})();
