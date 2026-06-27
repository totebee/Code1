(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium, sendResponse);
            return true;
        }
        if (request.action === 'capture_visible_area') {
            captureVisibleArea();
            sendResponse({status: 'ok'});
        }
        if (request.action === 'capture_selected_area') {
            startAreaSelection();
            sendResponse({status: 'ok'});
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

        let currentScroll = 0;
        const captures = [];

        // Handle sticky elements for premium users
        let stickyElements = [];
        if (isPremium) {
            stickyElements = Array.from(document.querySelectorAll('*')).filter(el => {
                const style = window.getComputedStyle(el);
                return style.position === 'fixed' || style.position === 'sticky';
            });
        }

        try {
            while (currentScroll < height) {
                // Hide sticky elements after the first capture to avoid duplicates
                if (currentScroll > 0 && isPremium) {
                    stickyElements.forEach(el => el.style.visibility = 'hidden');
                }

                window.scrollTo(0, currentScroll);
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
                stickyElements.forEach(el => el.style.visibility = '');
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

    async function captureVisibleArea() {
        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;
        const width = document.documentElement.clientWidth;
        const height = document.documentElement.clientHeight;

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
                crop: {
                    x: 0,
                    y: 0,
                    width: viewportWidth,
                    height: viewportHeight
                }
            });
        }
    }

    function startAreaSelection() {
        const overlay = document.createElement('div');
        overlay.id = 'kit-selection-overlay';
        Object.assign(overlay.style, {
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            backgroundColor: 'rgba(0,0,0,0.3)',
            zIndex: 999999,
            cursor: 'crosshair'
        });

        const selection = document.createElement('div');
        Object.assign(selection.style, {
            position: 'absolute',
            border: '2px solid #2563eb',
            backgroundColor: 'rgba(37, 99, 235, 0.1)',
            display: 'none'
        });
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
            if (rect.width > 5 && rect.height > 5) {
                document.body.removeChild(overlay);

                // Wait for overlay to disappear
                await new Promise(r => setTimeout(r, 100));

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
                        }
                    });
                }
            }
        };

        overlay.addEventListener('mousedown', onMouseDown);
        document.body.appendChild(overlay);

        // Escape to cancel
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                if (document.getElementById('kit-selection-overlay')) {
                    document.body.removeChild(overlay);
                }
                document.removeEventListener('keydown', onKeyDown);
            }
        };
        document.addEventListener('keydown', onKeyDown);
    }
})();
