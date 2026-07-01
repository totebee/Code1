(function() {
    if (window.hasScreenshotScript) {
        // Update listeners if needed or just return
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
            startSelectionCapture(sendResponse);
            return true;
        }
    });

    async function preScroll() {
        const height = document.documentElement.scrollHeight;
        const viewportHeight = window.innerHeight;
        let currentScroll = 0;

        while (currentScroll < height) {
            window.scrollTo(0, currentScroll);
            currentScroll += viewportHeight;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        window.scrollTo(0, 0);
        await new Promise(resolve => setTimeout(resolve, 200));
    }

    function toggleStickyElements(hide) {
        const elements = document.querySelectorAll('*');
        for (const el of elements) {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                if (hide) {
                    el.dataset.originalVisibility = el.style.visibility;
                    el.style.visibility = 'hidden';
                } else {
                    el.style.visibility = el.dataset.originalVisibility || '';
                    delete el.dataset.originalVisibility;
                }
            }
        }
    }

    async function startFullPageCapture(isPremium, sendResponse) {
        await preScroll();

        const body = document.body;
        const html = document.documentElement;
        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);
        const viewportHeight = window.innerHeight;

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        if (isPremium) toggleStickyElements(true);

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                await new Promise(resolve => setTimeout(resolve, 300));

                const response = await chrome.runtime.sendMessage({
                    action: 'capture_visible_tab'
                });

                if (response && response.dataUrl) {
                    captures.push({
                        dataUrl: response.dataUrl,
                        x: 0,
                        y: currentScroll
                    });
                }

                if (currentScroll + viewportHeight < height) {
                    currentScroll += viewportHeight;
                } else if (currentScroll < height - 1) {
                    currentScroll = height - viewportHeight;
                    if (currentScroll < 0) currentScroll = 0;
                    if (captures.some(c => c.y === currentScroll)) break;
                } else {
                    break;
                }
            }
        } catch (error) {
            console.error('Full page capture failed:', error);
        } finally {
            if (isPremium) toggleStickyElements(false);
            document.documentElement.style.overflow = originalOverflow;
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

    async function captureVisibleOnly(sendResponse) {
        const response = await chrome.runtime.sendMessage({ action: 'capture_visible_tab' });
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
                title: document.title,
                url: window.location.href
            });
        }
        sendResponse({status: 'done'});
    }

    function startSelectionCapture(sendResponse) {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.3);z-index:999999;cursor:crosshair;';

        const selection = document.createElement('div');
        selection.style.cssText = 'position:absolute;border:2px solid #2563eb;background:rgba(37,99,235,0.1);display:none;';
        overlay.appendChild(selection);
        document.body.appendChild(overlay);

        let startX, startY;

        overlay.onmousedown = (e) => {
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';

            overlay.onmousemove = (moveE) => {
                const curX = moveE.clientX;
                const curY = moveE.clientY;
                const left = Math.min(startX, curX);
                const top = Math.min(startY, curY);
                const width = Math.abs(curX - startX);
                const height = Math.abs(curY - startY);
                selection.style.left = left + 'px';
                selection.style.top = top + 'px';
                selection.style.width = width + 'px';
                selection.style.height = height + 'px';
            };
        };

        overlay.onmouseup = async (e) => {
            overlay.onmousemove = null;
            const endX = e.clientX;
            const endY = e.clientY;
            const left = Math.min(startX, endX);
            const top = Math.min(startY, endY);
            const width = Math.abs(endX - startX);
            const height = Math.abs(endY - startY);

            if (width < 5 || height < 5) {
                document.body.removeChild(overlay);
                return;
            }

            overlay.style.display = 'none';
            // Wait for overlay to disappear
            await new Promise(resolve => setTimeout(resolve, 50));

            const response = await chrome.runtime.sendMessage({ action: 'capture_visible_tab' });
            document.body.removeChild(overlay);

            if (response && response.dataUrl) {
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{
                        dataUrl: response.dataUrl,
                        x: 0,
                        y: 0
                    }],
                    crop: {
                        x: left,
                        y: top,
                        width: width,
                        height: height
                    },
                    totalWidth: window.innerWidth,
                    totalHeight: window.innerHeight,
                    devicePixelRatio: window.devicePixelRatio,
                    title: document.title,
                    url: window.location.href
                });
            }
        };

        sendResponse({status: 'started'});
    }
})();
