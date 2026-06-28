(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startFullPageCapture(request.isPremium, sendResponse);
            return true;
        } else if (request.action === 'capture_visible_area') {
            captureVisibleArea(sendResponse);
            return true;
        } else if (request.action === 'capture_selected_area') {
            startAreaSelection(sendResponse);
            return true;
        }
    });

    async function startFullPageCapture(isPremium, sendResponse) {
        const body = document.body;
        const html = document.documentElement;
        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);
        const viewportHeight = window.innerHeight;
        const originalOverflow = document.documentElement.style.overflow;

        document.documentElement.style.overflow = 'hidden';
        let currentScroll = 0;
        const captures = [];
        const stickyElements = [];

        if (isPremium) {
            const allElements = document.querySelectorAll('*');
            allElements.forEach(el => {
                const style = window.getComputedStyle(el);
                if (style.position === 'fixed' || style.position === 'sticky') {
                    stickyElements.push({element: el, originalVisibility: el.style.visibility});
                    el.style.visibility = 'hidden';
                }
            });
        }

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                await new Promise(resolve => setTimeout(resolve, 200));

                const response = await chrome.runtime.sendMessage({
                    action: 'capture_visible'
                });

                if (response && response.dataUrl) {
                    captures.push({
                        dataUrl: response.dataUrl,
                        x: 0,
                        y: currentScroll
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
        } finally {
            document.documentElement.style.overflow = originalOverflow;
            stickyElements.forEach(item => {
                item.element.style.visibility = item.originalVisibility;
            });
        }

        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: captures,
            totalWidth: window.innerWidth,
            totalHeight: height,
            devicePixelRatio: window.devicePixelRatio,
            title: document.title,
            url: window.location.href
        });
        sendResponse({status: 'done'});
    }

    async function captureVisibleArea(sendResponse) {
        const response = await chrome.runtime.sendMessage({action: 'capture_visible'});
        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: [{dataUrl: response.dataUrl, x: 0, y: 0}],
            totalWidth: window.innerWidth,
            totalHeight: window.innerHeight,
            devicePixelRatio: window.devicePixelRatio,
            title: document.title,
            url: window.location.href
        });
        sendResponse({status: 'done'});
    }

    function startAreaSelection(sendResponse) {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.3);z-index:2147483647;cursor:crosshair;';
        const selection = document.createElement('div');
        selection.style.cssText = 'position:absolute;border:2px solid #2563eb;background:rgba(37,99,235,0.1);display:none;';
        overlay.appendChild(selection);
        document.body.appendChild(overlay);

        let startX, startY;
        const onMouseDown = (e) => {
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.display = 'block';
        };

        const onMouseMove = (e) => {
            if (e.buttons !== 1) return;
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
            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);

            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            // Scroll into view if needed and capture
            window.scrollTo(window.scrollX + rect.left, window.scrollY + rect.top);
            await new Promise(r => setTimeout(r, 100));
            const response = await chrome.runtime.sendMessage({action: 'capture_visible'});

            chrome.runtime.sendMessage({
                action: 'show_result',
                captures: [{dataUrl: response.dataUrl, x: 0, y: 0}],
                totalWidth: rect.width,
                totalHeight: rect.height,
                devicePixelRatio: window.devicePixelRatio,
                crop: {
                    x: 0,
                    y: 0,
                    width: rect.width,
                    height: rect.height
                },
                title: document.title,
                url: window.location.href
            });
            sendResponse({status: 'done'});
        };

        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
    }
})();
