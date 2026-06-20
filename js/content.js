(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium, sendResponse);
            return true;
        }
        if (request.action === 'capture_visible_area') {
            captureVisibleArea(sendResponse);
            return true;
        }
        if (request.action === 'start_area_selection') {
            startAreaSelection(sendResponse);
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
                totalWidth: width,
                totalHeight: height,
                devicePixelRatio: window.devicePixelRatio,
                title: document.title,
                url: window.location.href
            });
        }
        sendResponse({status: 'done'});
    }

    function toggleStickyElements(hide) {
        const selectors = ['header', 'footer', 'nav', '[class*="sticky"]', '[class*="fixed"]', '[id*="sticky"]', '[id*="fixed"]'];
        selectors.forEach(selector => {
            document.querySelectorAll(selector).forEach(el => {
                if (hide) {
                    el.dataset.oldDisplay = el.style.display;
                    el.style.display = 'none';
                } else {
                    el.style.display = el.dataset.oldDisplay || '';
                    delete el.dataset.oldDisplay;
                }
            });
        });
    }

    async function startCapture(isPremium, sendResponse) {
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
                toggleStickyElements(false);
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
        document.body.appendChild(overlay);

        const selection = document.createElement('div');
        selection.style.border = '2px solid #4f46e5';
        selection.style.backgroundColor = 'rgba(79, 70, 229, 0.1)';
        selection.style.position = 'absolute';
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
            selection.style.width = width + 'px';
            selection.style.height = height + 'px';
            selection.style.left = Math.min(startX, currentX) + 'px';
            selection.style.top = Math.min(startY, currentY) + 'px';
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

            // Scroll to the selection before capturing
            const scrollX = window.scrollX + rect.left;
            const scrollY = window.scrollY + rect.top;

            window.scrollTo(scrollX, scrollY);
            await new Promise(resolve => setTimeout(resolve, 100));

            const response = await chrome.runtime.sendMessage({
                action: 'capture_visible',
                scrollX: window.scrollX,
                scrollY: window.scrollY,
                width: rect.width,
                height: rect.height,
                totalWidth: rect.width,
                totalHeight: rect.height,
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
                    totalWidth: rect.width,
                    totalHeight: rect.height,
                    devicePixelRatio: window.devicePixelRatio,
                    title: document.title,
                    url: window.location.href,
                    crop: {
                        x: 0,
                        y: 0,
                        width: rect.width,
                        height: rect.height
                    }
                });
            }
            sendResponse({status: 'done'});
        };

        overlay.addEventListener('mousedown', onMouseDown);

        // Handle escape key
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                document.body.removeChild(overlay);
                document.removeEventListener('keydown', onKeyDown);
                sendResponse({status: 'cancelled'});
            }
        };
        document.addEventListener('keydown', onKeyDown);
    }
})();
