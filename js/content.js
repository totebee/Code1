(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.options || {}, sendResponse);
            return true;
        } else if (request.action === 'init_area_selection') {
            initAreaSelection(sendResponse);
            return true;
        }
    });

    function getStickyElements() {
        const stickyElements = [];
        // Optimized: Check common tags and elements with likely class/id names first
        // This is much faster than checking every single element in the DOM
        const selectors = ['header', 'footer', 'nav', '[class*="sticky"]', '[class*="fixed"]', '[id*="sticky"]', '[id*="fixed"]'];
        const candidates = document.querySelectorAll(selectors.join(','));

        candidates.forEach(node => {
            const style = window.getComputedStyle(node);
            if (style.position === 'fixed' || style.position === 'sticky') {
                stickyElements.push({
                    element: node,
                    originalVisibility: node.style.visibility
                });
            }
        });
        return stickyElements;
    }

    async function startCapture(options, sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        // Handle sticky elements for full page capture
        let stickyElements = [];
        if (options.hideSticky) {
            stickyElements = getStickyElements();
            stickyElements.forEach(item => {
                item.element.style.visibility = 'hidden';
            });
        }

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                await new Promise(resolve => setTimeout(resolve, options.delay || 200));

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
            if (options.hideSticky) {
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
            zIndex: 999999,
            cursor: 'crosshair'
        });

        const selection = document.createElement('div');
        Object.assign(selection.style, {
            position: 'absolute',
            border: '2px dashed #3b82f6',
            backgroundColor: 'rgba(59, 130, 246, 0.2)',
            display: 'none'
        });
        overlay.appendChild(selection);
        document.body.appendChild(overlay);

        let startX, startY;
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

        const onMouseUp = async (e) => {
            if (!isDrawing) return;
            isDrawing = false;

            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            // Capture visible tab and then crop to selection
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
        };

        overlay.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);

        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                if (document.body.contains(overlay)) document.body.removeChild(overlay);
                window.removeEventListener('keydown', onKeyDown);
                window.removeEventListener('mousemove', onMouseMove);
                window.removeEventListener('mouseup', onMouseUp);
                sendResponse({status: 'cancelled'});
            }
        };
        window.addEventListener('keydown', onKeyDown);
    }
})();
