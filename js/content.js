(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(sendResponse);
            return true;
        } else if (request.action === 'capture_area') {
            initAreaSelection(sendResponse);
            return true;
        } else if (request.action === 'capture_visible') {
            captureVisible(sendResponse);
            return true;
        }
    });

    async function captureVisible(sendResponse) {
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

    function initAreaSelection(sendResponse) {
        const overlay = document.createElement('div');
        overlay.id = 'kit-selection-overlay';
        Object.assign(overlay.style, {
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            backgroundColor: 'rgba(0,0,0,0.3)',
            zIndex: 2147483647,
            cursor: 'crosshair'
        });

        const selection = document.createElement('div');
        selection.id = 'kit-selection-rect';
        Object.assign(selection.style, {
            position: 'absolute',
            border: '2px dashed #fff',
            backgroundColor: 'rgba(255,255,255,0.1)',
            display: 'none'
        });

        overlay.appendChild(selection);
        document.body.appendChild(overlay);

        let startX, startY, endX, endY;
        let isDrawing = false;

        const onMouseDown = (e) => {
            isDrawing = true;
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';
        };

        const onMouseMove = (e) => {
            if (!isDrawing) return;
            endX = e.clientX;
            endY = e.clientY;

            const x = Math.min(startX, endX);
            const y = Math.min(startY, endY);
            const width = Math.abs(startX - endX);
            const height = Math.abs(startY - endY);

            selection.style.left = x + 'px';
            selection.style.top = y + 'px';
            selection.style.width = width + 'px';
            selection.style.height = height + 'px';
        };

        const onMouseUp = async (e) => {
            if (!isDrawing) return;
            isDrawing = false;

            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            // Small delay to let overlay disappear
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
                    },
                    url: window.location.href,
                    title: document.title
                });
            }
            sendResponse({status: 'done'});
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
        };

        overlay.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
    }

    function getStickyElements() {
        const sticky = [];
        const tags = ['header', 'footer', 'nav', 'div', 'section', 'aside'];
        tags.forEach(tag => {
            const elements = document.getElementsByTagName(tag);
            for (let i = 0; i < elements.length; i++) {
                const style = window.getComputedStyle(elements[i]);
                if (style.position === 'fixed' || style.position === 'sticky') {
                    sticky.push({
                        element: elements[i],
                        originalVisibility: elements[i].style.visibility
                    });
                }
            }
        });
        return sticky;
    }

    async function startCapture(sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        const stickyElements = getStickyElements();

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                await new Promise(resolve => setTimeout(resolve, 500));

                // Hide sticky elements if not at top, and only if we are capturing more than one page
                const isMultiPage = height > viewportHeight;
                if (isMultiPage && currentScroll > 0) {
                    stickyElements.forEach(item => item.element.style.visibility = 'hidden');
                }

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

                // Restore visibility for next step or end
                stickyElements.forEach(item => item.element.style.visibility = item.originalVisibility);

                if (currentScroll + viewportHeight >= height) {
                    break;
                }
                currentScroll += viewportHeight;

                // Adjust for last segment
                if (currentScroll + viewportHeight > height) {
                    currentScroll = height - viewportHeight;
                    if (currentScroll < 0) currentScroll = 0;
                    // Check if already captured this position
                    if (captures.some(c => c.y === currentScroll)) break;
                }
            }
        } catch (error) {
            console.error('Capture failed:', error);
        } finally {
            document.documentElement.style.overflow = originalOverflow;
            stickyElements.forEach(item => item.element.style.visibility = item.originalVisibility);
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
})();
