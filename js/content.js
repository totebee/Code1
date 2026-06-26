(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium, sendResponse);
            return true;
        }
        if (request.action === 'start_selection') {
            startSelection();
            sendResponse({status: 'started'});
        }
    });

    function getStickyElements() {
        const elements = document.querySelectorAll('*');
        const stickyElements = [];
        elements.forEach(el => {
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
        }

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                await new Promise(resolve => setTimeout(resolve, 200));

                // Hide sticky elements after the first capture to avoid duplicates in subsequent shots
                if (isPremium && currentScroll > 0) {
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
            pageData: {
                title: document.title,
                url: window.location.href
            }
        });

        sendResponse({status: 'done'});
    }

    function startSelection() {
        const overlay = document.createElement('div');
        overlay.id = 'kit-selection-overlay';
        Object.assign(overlay.style, {
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            background: 'rgba(0,0,0,0.5)',
            zIndex: 999999,
            cursor: 'crosshair'
        });

        const selection = document.createElement('div');
        Object.assign(selection.style, {
            position: 'absolute',
            border: '2px dashed #4f46e5',
            background: 'rgba(79, 70, 229, 0.2)',
            display: 'none'
        });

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
            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) return;

            // Wait a bit for overlay to disappear
            await new Promise(r => setTimeout(r, 100));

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
                    },
                    pageData: {
                        title: document.title,
                        url: window.location.href
                    }
                });
            }
        };

        overlay.addEventListener('mousedown', onMouseDown);
        overlay.addEventListener('mousemove', onMouseMove);
        overlay.addEventListener('mouseup', onMouseUp);

        // Escape to cancel
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                document.body.removeChild(overlay);
                document.removeEventListener('keydown', onKeyDown);
            }
        };
        document.addEventListener('keydown', onKeyDown);
    }
})();
