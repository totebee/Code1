(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.options || {}, sendResponse);
            return true;
        }
        if (request.action === 'init_area_capture') {
            initAreaCapture(sendResponse);
            return true;
        }
    });

    function initAreaCapture(sendResponse) {
        const overlay = document.createElement('div');
        overlay.id = 'kit-area-capture-overlay';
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
            border: '2px dashed #fff',
            background: 'rgba(255,255,255,0.1)',
            display: 'none'
        });
        overlay.appendChild(selection);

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
            const width = Math.abs(startX - currentX);
            const height = Math.abs(startY - currentY);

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

            // Scroll to the area and capture
            window.scrollTo(rect.left + window.scrollX, rect.top + window.scrollY);
            await new Promise(r => setTimeout(r, 100));

            const response = await chrome.runtime.sendMessage({
                action: 'capture_visible'
            });

            if (response && response.dataUrl) {
                const dpr = window.devicePixelRatio;
                // We need to crop this in the result page or here
                // For area capture, we'll pass the crop coordinates
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{
                        dataUrl: response.dataUrl,
                        x: 0,
                        y: 0
                    }],
                    totalWidth: rect.width,
                    totalHeight: rect.height,
                    crop: {
                        x: 0,
                        y: 0,
                        w: rect.width * dpr,
                        h: rect.height * dpr
                    },
                    devicePixelRatio: dpr,
                    url: window.location.href,
                    title: document.title
                });
            }
            sendResponse({status: 'done'});
        };

        overlay.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);

        document.body.appendChild(overlay);
    }

    async function startCapture(options, sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        // Hide scrollbars
        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        // Sticky handling for Premium users
        let stickyElements = [];
        if (options.handleSticky) {
            const allElements = document.querySelectorAll('*');
            allElements.forEach(el => {
                const style = window.getComputedStyle(el);
                if (style.position === 'fixed' || style.position === 'sticky') {
                    stickyElements.push({
                        element: el,
                        originalVisibility: el.style.visibility
                    });
                }
            });
        }

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);

                // If not at the very top, and we're handling stickies, hide them
                if (currentScroll > 0 && options.handleSticky) {
                    stickyElements.forEach(item => {
                        item.element.style.visibility = 'hidden';
                    });
                }

                // Wait for any lazy-loaded content or animations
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

                // Restore stickies for the next scroll or if we're done
                if (options.handleSticky) {
                    stickyElements.forEach(item => {
                        item.element.style.visibility = item.originalVisibility;
                    });
                }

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
            // Ensure stickies are restored
            if (options.handleSticky) {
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
})();
