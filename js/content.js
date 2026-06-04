(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(sendResponse);
            return true;
        }
        if (request.action === 'start_area_selection') {
            startAreaSelection(sendResponse);
            return true;
        }
    });

    function getStickyElements() {
        const stickyElements = [];
        // Optimized: only check direct children of body and a few levels deep, or elements likely to be sticky
        const candidates = document.querySelectorAll('header, footer, nav, [style*="position: fixed"], [style*="position: sticky"], body > *');
        for (const el of candidates) {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                stickyElements.push({
                    element: el,
                    originalVisibility: el.style.visibility
                });
            }
        }
        return stickyElements;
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

                if (currentScroll > 0) {
                    stickyElements.forEach(item => item.element.style.visibility = 'hidden');
                }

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
            stickyElements.forEach(item => item.element.style.visibility = item.originalVisibility);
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
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.3);z-index:999999;cursor:crosshair;';

        const selection = document.createElement('div');
        selection.style.cssText = 'position:absolute;border:2px dashed #fff;background:rgba(255,255,255,0.1);display:none;';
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
        };

        const onMouseMove = (e) => {
            if (e.buttons !== 1) return;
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
            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width > 2 && rect.height > 2) {
                await new Promise(r => setTimeout(r, 100));

                const response = await chrome.runtime.sendMessage({action: 'capture_visible'});

                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{
                        dataUrl: response.dataUrl,
                        x: 0,
                        y: 0,
                        crop: {
                            x: rect.left * window.devicePixelRatio,
                            y: rect.top * window.devicePixelRatio,
                            width: rect.width * window.devicePixelRatio,
                            height: rect.height * window.devicePixelRatio
                        }
                    }],
                    totalWidth: rect.width,
                    totalHeight: rect.height,
                    devicePixelRatio: window.devicePixelRatio,
                    isAreaCapture: true,
                    title: document.title,
                    url: window.location.href
                });
            }
            sendResponse({status: 'selection_done'});
        };

        overlay.addEventListener('mousedown', onMouseDown);
        overlay.addEventListener('mousemove', onMouseMove);
        overlay.addEventListener('mouseup', onMouseUp);
    }
})();
