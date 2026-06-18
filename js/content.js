(function() {
    if (window.hasScreenshotScript) {
        // Update listeners if already injected
        return;
    }
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startFullPageCapture(request.isPremium, sendResponse);
            return true;
        } else if (request.action === 'capture_visible_only') {
            captureVisibleOnly(sendResponse);
            return true;
        } else if (request.action === 'capture_selection') {
            initSelectionTool(sendResponse);
            return true;
        }
    });

    function toggleStickyElements(hide) {
        const selectors = [
            'header', 'footer', 'nav',
            '[class*="sticky"]', '[class*="fixed"]',
            '[id*="sticky"]', '[id*="fixed"]'
        ];
        selectors.forEach(selector => {
            document.querySelectorAll(selector).forEach(el => {
                if (hide) {
                    if (el.style.display !== 'none') {
                        el.setAttribute('data-original-display', el.style.display);
                        el.style.display = 'none';
                    }
                } else {
                    const original = el.getAttribute('data-original-display');
                    if (original !== null) {
                        el.style.display = original;
                        el.removeAttribute('data-original-display');
                    } else {
                        el.style.display = '';
                    }
                }
            });
        });
    }

    async function captureVisibleOnly(sendResponse) {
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
                devicePixelRatio: window.devicePixelRatio
            });
        }
        sendResponse({status: 'done'});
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

        if (isPremium) {
            toggleStickyElements(true);
        }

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
                        x: window.scrollX,
                        y: window.scrollY
                    });
                }

                currentScroll += viewportHeight;
                if (currentScroll >= height && (currentScroll - viewportHeight) < (height - 1)) {
                    currentScroll = Math.max(0, height - viewportHeight);
                    if (captures.some(c => c.y === currentScroll)) break;
                } else if (currentScroll >= height) {
                    break;
                }
            }
        } catch (error) {
            console.error('Capture failed:', error);
        } finally {
            if (isPremium) {
                toggleStickyElements(false);
            }
            document.documentElement.style.overflow = originalOverflow;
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

    function initSelectionTool(sendResponse) {
        const overlay = document.createElement('div');
        overlay.style.cssText = `
            position: fixed;
            top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0,0,0,0.3);
            z-index: 999999;
            cursor: crosshair;
        `;

        const selection = document.createElement('div');
        selection.style.cssText = `
            position: absolute;
            border: 2px solid #2563eb;
            background: rgba(37, 99, 235, 0.1);
            display: none;
        `;

        overlay.appendChild(selection);
        document.body.appendChild(overlay);

        let startX, startY;
        let isDrawing = false;

        const mousedown = (e) => {
            isDrawing = true;
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';
        };

        const mousemove = (e) => {
            if (!isDrawing) return;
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
        };

        const mouseup = async (e) => {
            if (!isDrawing) return;
            isDrawing = false;

            const rect = selection.getBoundingClientRect();
            if (rect.width < 5 || rect.height < 5) {
                document.body.removeChild(overlay);
                return;
            }

            overlay.style.display = 'none';

            // Give a moment for the overlay to disappear
            await new Promise(r => setTimeout(r, 100));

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
                    }
                });
            }

            document.body.removeChild(overlay);
            sendResponse({status: 'done'});
        };

        overlay.addEventListener('mousedown', mousedown);
        window.addEventListener('mousemove', mousemove);
        window.addEventListener('mouseup', mouseup);
    }
})();
