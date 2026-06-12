(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(sendResponse, request.isPremium);
            return true; // Keep message channel open
        } else if (request.action === 'capture_visible_area') {
            captureVisibleArea(sendResponse);
            return true;
        } else if (request.action === 'capture_selected_area') {
            initAreaCapture(sendResponse);
            return true;
        }
    });

    async function startCapture(sendResponse, isPremium) {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        // Smart Sticky Handling (Premium)
        const stickyElements = [];
        if (isPremium) {
            const allElements = document.querySelectorAll('*');
            allElements.forEach(el => {
                const style = window.getComputedStyle(el);
                if (style.position === 'fixed' || style.position === 'sticky') {
                    stickyElements.push({
                        element: el,
                        originalVisibility: el.style.visibility
                    });
                }
            });
        }

        // Hide scrollbars
        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                // Hide sticky elements after first frame to avoid duplicates
                if (isPremium && currentScroll > 0) {
                    stickyElements.forEach(item => {
                        item.element.style.visibility = 'hidden';
                    });
                }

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
            if (isPremium) {
                stickyElements.forEach(item => {
                    item.element.style.visibility = item.originalVisibility;
                });
            }
        }

        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: captures,
            totalWidth: width,
            totalHeight: height,
            devicePixelRatio: window.devicePixelRatio,
            url: window.location.href,
            title: document.title
        });

        sendResponse({status: 'done'});
    }

    async function captureVisibleArea(sendResponse) {
        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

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
                totalWidth: viewportWidth,
                totalHeight: viewportHeight,
                devicePixelRatio: window.devicePixelRatio,
                url: window.location.href,
                title: document.title
            });
        }
        sendResponse({status: 'done'});
    }

    function initAreaCapture(sendResponse) {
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
        selection.style.border = '2px solid #4f46e5';
        selection.style.backgroundColor = 'rgba(79, 70, 229, 0.1)';
        selection.style.position = 'fixed';
        selection.style.display = 'none';
        overlay.appendChild(selection);

        let startX, startY;

        const onMouseDown = (e) => {
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';
            overlay.addEventListener('mousemove', onMouseMove);
            overlay.addEventListener('mouseup', onMouseUp);
        };

        const onMouseMove = (e) => {
            const currentX = e.clientX;
            const currentY = e.clientY;
            const width = Math.abs(currentX - startX);
            const height = Math.abs(currentY - startY);
            selection.style.left = Math.min(startX, currentX) + 'px';
            selection.style.top = Math.min(startY, currentY) + 'px';
            selection.style.width = width + 'px';
            selection.style.height = height + 'px';
        };

        const onMouseUp = async (e) => {
            overlay.removeEventListener('mousemove', onMouseMove);
            overlay.removeEventListener('mouseup', onMouseUp);
            overlay.style.display = 'none';

            const rect = selection.getBoundingClientRect();
            if (rect.width > 5 && rect.height > 5) {
                // We need to capture the visible part and then crop it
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
                            y: rect.top,
                            width: rect.width,
                            height: rect.height
                        },
                        url: window.location.href,
                        title: document.title
                    });
                }
            }
            document.body.removeChild(overlay);
            sendResponse({status: 'done'});
        };

        overlay.addEventListener('mousedown', onMouseDown);
        document.body.appendChild(overlay);
    }
})();
