(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium, sendResponse);
            return true;
        } else if (request.action === 'start_selection') {
            startSelection(request.isPremium);
            sendResponse({status: 'selection_started'});
        }
    });

    async function preScroll() {
        const height = document.documentElement.scrollHeight;
        const viewportHeight = window.innerHeight;
        let currentScroll = 0;
        while (currentScroll < height) {
            window.scrollTo(0, currentScroll);
            await new Promise(resolve => setTimeout(resolve, 50));
            currentScroll += viewportHeight;
        }
        window.scrollTo(0, 0);
        await new Promise(resolve => setTimeout(resolve, 200));
    }

    function handleStickyElements(hide, isPremium) {
        if (!isPremium) return [];
        const elements = document.querySelectorAll('*');
        const hiddenElements = [];
        elements.forEach(el => {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                if (hide) {
                    if (el.style.visibility !== 'hidden') {
                        hiddenElements.push({element: el, originalVisibility: el.style.visibility});
                        el.style.visibility = 'hidden';
                    }
                }
            }
        });
        return hiddenElements;
    }

    async function startCapture(isPremium, sendResponse) {
        await preScroll();

        const body = document.body;
        const html = document.documentElement;
        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);
        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        let currentScroll = 0;
        const captures = [];
        const stickyElements = handleStickyElements(true, isPremium);

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                await new Promise(resolve => setTimeout(resolve, 250));

                const response = await chrome.runtime.sendMessage({
                    action: 'capture_visible'
                });

                const percent = (currentScroll / height) * 100;
                chrome.runtime.sendMessage({
                    action: 'update_progress',
                    percent: percent
                });

                if (response && response.dataUrl) {
                    captures.push({
                        dataUrl: response.dataUrl,
                        x: 0, // Since we scroll and capture visible, x is relative to scroll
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
        } catch (error) {
            console.error('Capture failed:', error);
        } finally {
            document.documentElement.style.overflow = originalOverflow;
            stickyElements.forEach(item => {
                item.element.style.visibility = item.originalVisibility;
            });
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

    function startSelection(isPremium) {
        const overlay = document.createElement('div');
        overlay.style.position = 'fixed';
        overlay.style.top = '0';
        overlay.style.left = '0';
        overlay.style.width = '100%';
        overlay.style.height = '100%';
        overlay.style.backgroundColor = 'rgba(0,0,0,0.3)';
        overlay.style.zIndex = '2147483647';
        overlay.style.cursor = 'crosshair';
        document.body.appendChild(overlay);

        const selection = document.createElement('div');
        selection.style.border = '2px solid #2563eb';
        selection.style.backgroundColor = 'rgba(37, 99, 235, 0.1)';
        selection.style.position = 'absolute';
        selection.style.display = 'none';
        overlay.appendChild(selection);

        let startX, startY;

        overlay.addEventListener('mousedown', e => {
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';
        });

        overlay.addEventListener('mousemove', e => {
            if (!startX) return;
            const currentX = e.clientX;
            const currentY = e.clientY;
            const width = Math.abs(currentX - startX);
            const height = Math.abs(currentY - startY);
            selection.style.width = width + 'px';
            selection.style.height = height + 'px';
            selection.style.left = Math.min(startX, currentX) + 'px';
            selection.style.top = Math.min(startY, currentY) + 'px';
        });

        overlay.addEventListener('mouseup', async e => {
            const endX = e.clientX;
            const endY = e.clientY;
            const width = Math.abs(endX - startX);
            const height = Math.abs(endY - startY);
            const left = Math.min(startX, endX);
            const top = Math.min(startY, endY);

            overlay.remove();

            if (width > 5 && height > 5) {
                // Scroll to selection to make it visible for capture
                window.scrollTo(window.scrollX + left, window.scrollY + top);
                await new Promise(resolve => setTimeout(resolve, 150));

                const response = await chrome.runtime.sendMessage({action: 'capture_visible'});
                if (response && response.dataUrl) {
                    chrome.runtime.sendMessage({
                        action: 'show_result',
                        captures: [{
                            dataUrl: response.dataUrl,
                            x: 0,
                            y: 0
                        }],
                        totalWidth: width,
                        totalHeight: height,
                        devicePixelRatio: window.devicePixelRatio,
                        title: document.title,
                        url: window.location.href,
                        crop: {
                            x: 0,
                            y: 0,
                            width: width,
                            height: height
                        }
                    });
                }
            }
        });
    }
})();
