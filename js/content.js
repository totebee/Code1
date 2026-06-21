(function() {
    if (window.hasKitScreenshotScript) return;
    window.hasKitScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startFullPageCapture(request.isPremium, sendResponse);
            return true;
        }
        if (request.action === 'start_area_selection') {
            startAreaSelection(sendResponse);
            return true;
        }
    });

    // --- Sticky Element Handling ---
    let hiddenElements = [];
    function toggleStickyElements(hide) {
        const selectors = [
            'header', 'footer', 'nav',
            '[class*="sticky"]', '[class*="fixed"]',
            '[id*="sticky"]', '[id*="fixed"]'
        ];

        if (hide) {
            selectors.forEach(selector => {
                document.querySelectorAll(selector).forEach(el => {
                    const style = window.getComputedStyle(el);
                    if (style.position === 'fixed' || style.position === 'sticky') {
                        hiddenElements.push({el, originalVisibility: el.style.visibility});
                        el.style.visibility = 'hidden';
                    }
                });
            });
        } else {
            hiddenElements.forEach(({el, originalVisibility}) => {
                el.style.visibility = originalVisibility;
            });
            hiddenElements = [];
        }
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
                await new Promise(resolve => setTimeout(resolve, 250)); // Stability delay

                const response = await chrome.runtime.sendMessage({
                    action: 'capture_visible',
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
                if (currentScroll >= height && (currentScroll - viewportHeight) < (height - 1)) {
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
            if (isPremium) toggleStickyElements(false);
            document.documentElement.style.overflow = originalOverflow;
            window.scrollTo(0, 0);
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

    // --- Area Selection ---
    function startAreaSelection(sendResponse) {
        const overlay = document.createElement('div');
        overlay.id = 'kit-selection-overlay';
        Object.assign(overlay.style, {
            position: 'fixed',
            top: '0',
            left: '0',
            width: '100vw',
            height: '100vh',
            background: 'rgba(0,0,0,0.3)',
            zIndex: '2147483647',
            cursor: 'crosshair'
        });

        const selection = document.createElement('div');
        Object.assign(selection.style, {
            position: 'absolute',
            border: '2px solid #2563eb',
            background: 'rgba(37, 99, 235, 0.1)',
            display: 'none'
        });
        overlay.appendChild(selection);

        let startX, startY;

        const onMouseDown = (e) => {
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = `${startX}px`;
            selection.style.top = `${startY}px`;
            selection.style.width = '0';
            selection.style.height = '0';
            selection.style.display = 'block';

            overlay.addEventListener('mousemove', onMouseMove);
            overlay.addEventListener('mouseup', onMouseUp);
        };

        const onMouseMove = (e) => {
            const currentX = e.clientX;
            const currentY = e.clientY;

            const left = Math.min(startX, currentX);
            const top = Math.min(startY, currentY);
            const width = Math.abs(startX - currentX);
            const height = Math.abs(startY - currentY);

            selection.style.left = `${left}px`;
            selection.style.top = `${top}px`;
            selection.style.width = `${width}px`;
            selection.style.height = `${height}px`;
        };

        const onMouseUp = async (e) => {
            overlay.removeEventListener('mousemove', onMouseMove);
            overlay.removeEventListener('mouseup', onMouseUp);
            overlay.removeEventListener('mousedown', onMouseDown);

            const rect = selection.getBoundingClientRect();
            if (rect.width < 5 || rect.height < 5) {
                document.body.removeChild(overlay);
                return;
            }

            // Hide overlay before capture
            overlay.style.display = 'none';

            // Scroll to the selection if needed (though it's in viewport, let's be safe)
            // But we are capturing the current viewport, so we just need the coordinates relative to viewport.

            setTimeout(async () => {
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
                        crop: {
                            x: rect.left,
                            y: rect.top,
                            width: rect.width,
                            height: rect.height
                        },
                        totalWidth: window.innerWidth,
                        totalHeight: window.innerHeight,
                        devicePixelRatio: window.devicePixelRatio,
                        title: document.title,
                        url: window.location.href
                    });
                }
                document.body.removeChild(overlay);
            }, 100);
        };

        overlay.addEventListener('mousedown', onMouseDown);
        document.body.appendChild(overlay);
        sendResponse({status: 'started'});
    }
})();
