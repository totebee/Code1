(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'full') {
            startFullCapture(request.isPremium, sendResponse);
            return true;
        } else if (request.action === 'visible') {
            startVisibleCapture(sendResponse);
            return true;
        } else if (request.action === 'selected') {
            startSelectedCapture(sendResponse);
            return true;
        }
    });

    async function startVisibleCapture(sendResponse) {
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
                devicePixelRatio: window.devicePixelRatio
            });
        }
        sendResponse({status: 'done'});
    }

    async function startFullCapture(isPremium, sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        let hiddenElements = [];
        if (isPremium) {
            hiddenElements = hideStickyElements();
        }

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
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
            if (isPremium) {
                showStickyElements(hiddenElements);
            }
        }

        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: captures,
            totalWidth: width,
            totalHeight: height,
            devicePixelRatio: window.devicePixelRatio,
            pageTitle: document.title,
            pageUrl: window.location.href
        });

        sendResponse({status: 'done'});
    }

    function hideStickyElements() {
        const elements = document.querySelectorAll('header, footer, nav, [class*="sticky"], [class*="fixed"], [id*="sticky"], [id*="fixed"]');
        const hidden = [];
        elements.forEach(el => {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                hidden.push({el: el, originalVisibility: el.style.visibility});
                el.style.visibility = 'hidden';
            }
        });
        return hidden;
    }

    function showStickyElements(elements) {
        elements.forEach(item => {
            item.el.style.visibility = item.originalVisibility;
        });
    }

    function startSelectedCapture(sendResponse) {
        const overlay = document.createElement('div');
        overlay.style.position = 'fixed';
        overlay.style.top = '0';
        overlay.style.left = '0';
        overlay.style.width = '100%';
        overlay.style.height = '100%';
        overlay.style.backgroundColor = 'rgba(0,0,0,0.3)';
        overlay.style.zIndex = '999999';
        overlay.style.cursor = 'crosshair';

        const selection = document.createElement('div');
        selection.style.border = '2px dashed #fff';
        selection.style.backgroundColor = 'rgba(255,255,255,0.1)';
        selection.style.position = 'absolute';
        overlay.appendChild(selection);

        let startX, startY;

        overlay.onmousedown = (e) => {
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';

            overlay.onmousemove = (e) => {
                const curX = e.clientX;
                const curY = e.clientY;
                selection.style.width = Math.abs(curX - startX) + 'px';
                selection.style.height = Math.abs(curY - startY) + 'px';
                selection.style.left = Math.min(curX, startX) + 'px';
                selection.style.top = Math.min(curY, startY) + 'px';
            };
        };

        overlay.onmouseup = async (e) => {
            overlay.onmousemove = null;
            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            // Scroll to the selection to ensure it's visible for captureVisibleTab
            window.scrollTo(window.scrollX + rect.left, window.scrollY + rect.top);
            await new Promise(r => setTimeout(r, 100));

            const response = await chrome.runtime.sendMessage({
                action: 'capture_visible'
            });

            if (response && response.dataUrl) {
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{
                        dataUrl: response.dataUrl,
                        x: 0, // Since we scrolled to it, it should be at 0,0 in the capture
                        y: 0
                    }],
                    totalWidth: rect.width,
                    totalHeight: rect.height,
                    devicePixelRatio: window.devicePixelRatio,
                    crop: {
                        x: 0,
                        y: 0,
                        width: rect.width,
                        height: rect.height
                    },
                    pageTitle: document.title,
                    pageUrl: window.location.href
                });
            }
            sendResponse({status: 'done'});
        };

        document.body.appendChild(overlay);
    }
})();
