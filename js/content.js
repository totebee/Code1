(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium, sendResponse);
            return true;
        }
        if (request.action === 'init_selection') {
            initSelection(sendResponse);
            return true;
        }
    });

    function getStickyElements() {
        const stickyElements = [];
        const allElements = document.querySelectorAll('header, footer, nav, [class*="sticky"], [class*="fixed"], [id*="sticky"], [id*="fixed"]');

        allElements.forEach(el => {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                stickyElements.push({
                    element: el,
                    originalVisibility: el.style.visibility
                });
            }
        });
        return stickyElements;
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

        let stickyElements = [];
        if (isPremium) {
            stickyElements = getStickyElements();
            stickyElements.forEach(item => item.element.style.visibility = 'hidden');
        }

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                await new Promise(resolve => setTimeout(resolve, 250));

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
                stickyElements.forEach(item => item.element.style.visibility = item.originalVisibility);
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

    function initSelection(sendResponse) {
        const overlay = document.createElement('div');
        overlay.id = 'kit-selection-overlay';
        overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.3);
            z-index: 2147483647;
            cursor: crosshair;
        `;

        const selection = document.createElement('div');
        selection.style.cssText = `
            position: absolute;
            border: 2px solid #4f46e5;
            background: rgba(79, 70, 229, 0.1);
            display: none;
        `;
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
            overlay.removeEventListener('mousedown', onMouseDown);

            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            // Capture visible part and crop it later or scroll to it?
            // For Selected Area, usually it's within the visible viewport when selecting.
            // If it's not, we'd need more complex logic.
            // Let's assume for now it's visible.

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
                    url: window.location.href,
                    title: document.title
                });
                sendResponse({status: 'done'});
            }
        };

        overlay.addEventListener('mousedown', onMouseDown);

        // Escape to cancel
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                document.body.removeChild(overlay);
                window.removeEventListener('keydown', onKeyDown);
                sendResponse({status: 'cancelled'});
            }
        };
        window.addEventListener('keydown', onKeyDown);
    }
})();
