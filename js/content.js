(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium, sendResponse);
            return true;
        } else if (request.action === 'start_selection') {
            initSelection(request.isPremium);
            sendResponse({status: 'started'});
        }
    });

    async function preScroll() {
        const height = document.documentElement.scrollHeight;
        const viewportHeight = window.innerHeight;
        let current = 0;

        while (current < height) {
            window.scrollTo(0, current);
            await new Promise(r => setTimeout(r, 100));
            current += viewportHeight;
        }
        window.scrollTo(0, 0);
        await new Promise(r => setTimeout(r, 500));
    }

    async function startCapture(isPremium, sendResponse) {
        // Pre-scroll to trigger lazy loading
        await preScroll();

        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        // Hide sticky elements if premium
        let stickyElements = [];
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

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                await new Promise(resolve => setTimeout(resolve, 300));

                const response = await chrome.runtime.sendMessage({
                    action: 'capture_visible'
                });

                if (response && response.dataUrl) {
                    captures.push({
                        dataUrl: response.dataUrl,
                        x: 0, // Since we scroll, the capture is always from 0 to viewportWidth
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
            // Restore sticky elements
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

        if (sendResponse) sendResponse({status: 'done'});
    }

    function initSelection(isPremium) {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.3);z-index:999999;cursor:crosshair;';

        const selection = document.createElement('div');
        selection.style.cssText = 'position:absolute;border:2px solid #4f46e5;background:rgba(79,70,229,0.1);display:none;';

        overlay.appendChild(selection);
        document.body.appendChild(overlay);

        let startX, startY, isDrawing = false;

        overlay.onmousedown = (e) => {
            startX = e.clientX;
            startY = e.clientY;
            isDrawing = true;
            selection.style.display = 'block';
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
        };

        overlay.onmousemove = (e) => {
            if (!isDrawing) return;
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

        overlay.onmouseup = async (e) => {
            isDrawing = false;
            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) return;

            // Scroll to the selection to capture it correctly
            window.scrollTo(rect.left + window.scrollX, rect.top + window.scrollY);
            await new Promise(r => setTimeout(r, 100));

            const response = await chrome.runtime.sendMessage({action: 'capture_visible'});

            if (response && response.dataUrl) {
                // We need to crop this in the result page
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{
                        dataUrl: response.dataUrl,
                        x: 0,
                        y: 0
                    }],
                    totalWidth: rect.width,
                    totalHeight: rect.height,
                    devicePixelRatio: window.devicePixelRatio,
                    title: document.title,
                    url: window.location.href,
                    crop: {
                        x: (rect.left) * window.devicePixelRatio,
                        y: (rect.top) * window.devicePixelRatio,
                        width: rect.width * window.devicePixelRatio,
                        height: rect.height * window.devicePixelRatio
                    }
                });
            }
        };
    }
})();
