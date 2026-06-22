(function() {
    if (window.hasScreenshotScript) {
        // Update message listener if needed or just return
        return;
    }
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startFullPageCapture(request.isPremium, sendResponse);
            return true;
        } else if (request.action === 'capture_visible_area') {
            captureVisibleArea(sendResponse);
            return true;
        } else if (request.action === 'capture_selected_area') {
            initAreaSelection(sendResponse);
            return true;
        }
    });

    async function captureVisibleArea(sendResponse) {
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
                devicePixelRatio: window.devicePixelRatio
            });
            sendResponse({status: 'done'});
        }
    }

    function toggleStickyElements(hide) {
        const selectors = [
            'header', 'footer', 'nav',
            '[class*="sticky"]', '[class*="fixed"]',
            '[id*="sticky"]', '[id*="fixed"]'
        ];
        selectors.forEach(selector => {
            document.querySelectorAll(selector).forEach(el => {
                if (hide) {
                    el.dataset.oldVisibility = el.style.visibility;
                    el.style.visibility = 'hidden';
                } else {
                    el.style.visibility = el.dataset.oldVisibility || '';
                }
            });
        });
    }

    async function startFullPageCapture(isPremium, sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        if (isPremium) toggleStickyElements(true);

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                await new Promise(resolve => setTimeout(resolve, 250));

                const response = await chrome.runtime.sendMessage({
                    action: 'capture_visible'
                });

                if (response && response.dataUrl) {
                    captures.push({
                        dataUrl: response.dataUrl,
                        x: 0, // Since we are scrolling and capturing the viewport
                        y: currentScroll
                    });
                }

                currentScroll += viewportHeight;
                if (currentScroll >= height && captures.length > 0 && (currentScroll - viewportHeight) < (height - viewportHeight)) {
                    currentScroll = height - viewportHeight;
                    if (currentScroll < 0) currentScroll = 0;
                    // Check if we already have this scroll position
                    if (captures.some(c => c.y === currentScroll)) break;
                } else if (currentScroll >= height) {
                    break;
                }
            }
        } catch (error) {
            console.error('Capture failed:', error);
        } finally {
            if (isPremium) toggleStickyElements(false);
            document.documentElement.style.overflow = originalOverflow;
            window.scrollTo(0, 0);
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

    function initAreaSelection(sendResponse) {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.3);z-index:999999;cursor:crosshair;';

        const selection = document.createElement('div');
        selection.style.cssText = 'position:absolute;border:2px solid #2563eb;background:rgba(37,99,235,0.1);display:none;';

        overlay.appendChild(selection);
        document.body.appendChild(overlay);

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

            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            // Capture visible part and then crop
            const response = await chrome.runtime.sendMessage({action: 'capture_visible'});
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
                    }
                });
                sendResponse({status: 'done'});
            }
        };

        overlay.addEventListener('mousedown', onMouseDown);

        // Allow escape to cancel
        window.addEventListener('keydown', function escListener(e) {
            if (e.key === 'Escape') {
                if (document.body.contains(overlay)) {
                    document.body.removeChild(overlay);
                }
                window.removeEventListener('keydown', escListener);
                sendResponse({status: 'cancelled'});
            }
        });
    }
})();
