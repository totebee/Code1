(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startFullPageCapture(request.isPremium, sendResponse);
            return true;
        } else if (request.action === 'capture_selection') {
            startSelectionCapture(sendResponse);
            return true;
        }
    });

    async function startFullPageCapture(isPremium, sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        // Pre-scrolling to trigger lazy loading
        const totalHeight = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const viewportHeight = window.innerHeight;

        // Quick scroll to bottom and back to top to trigger lazy loaders
        for (let y = 0; y < totalHeight; y += viewportHeight * 2) {
            window.scrollTo(0, y);
            await new Promise(r => setTimeout(r, 50));
        }
        window.scrollTo(0, 0);
        await new Promise(r => setTimeout(r, 500));

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        // Hide sticky elements if premium
        const stickyElements = [];
        if (isPremium) {
            const allElements = document.querySelectorAll('*');
            for (const el of allElements) {
                try {
                    const style = window.getComputedStyle(el);
                    if (style.position === 'fixed' || style.position === 'sticky') {
                        stickyElements.push({element: el, originalVisibility: el.style.visibility});
                        el.style.visibility = 'hidden';
                    }
                } catch(e) {}
            }
        }

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                await new Promise(resolve => setTimeout(resolve, 300)); // More time for dynamic content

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
        } catch (error) {
            console.error('Capture failed:', error);
        } finally {
            document.documentElement.style.overflow = originalOverflow;
            for (const item of stickyElements) {
                item.element.style.visibility = item.originalVisibility;
            }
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

    function startSelectionCapture(sendResponse) {
        const overlay = document.createElement('div');
        overlay.id = 'kit-selection-overlay';
        overlay.style.position = 'fixed';
        overlay.style.top = '0';
        overlay.style.left = '0';
        overlay.style.width = '100%';
        overlay.style.height = '100%';
        overlay.style.backgroundColor = 'rgba(0,0,0,0.4)';
        overlay.style.cursor = 'crosshair';
        overlay.style.zIndex = '2147483647';
        document.body.appendChild(overlay);

        const selection = document.createElement('div');
        selection.style.border = '2px solid #2563eb';
        selection.style.backgroundColor = 'rgba(37, 99, 235, 0.1)';
        selection.style.position = 'absolute';
        selection.style.display = 'none';
        overlay.appendChild(selection);

        let startX, startY;

        const onMouseDown = (e) => {
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0';
            selection.style.height = '0';
            selection.style.display = 'block';

            overlay.addEventListener('mousemove', onMouseMove);
            overlay.addEventListener('mouseup', onMouseUp);
        };

        const onMouseMove = (e) => {
            const left = Math.min(startX, e.clientX);
            const top = Math.min(startY, e.clientY);
            const width = Math.abs(e.clientX - startX);
            const height = Math.abs(e.clientY - startY);

            selection.style.left = left + 'px';
            selection.style.top = top + 'px';
            selection.style.width = width + 'px';
            selection.style.height = height + 'px';
        };

        const onMouseUp = async (e) => {
            overlay.removeEventListener('mousemove', onMouseMove);
            overlay.removeEventListener('mouseup', onMouseUp);
            overlay.removeEventListener('mousedown', onMouseDown);

            const rect = selection.getBoundingClientRect();

            // Scroll to the selection before capturing to avoid coordinate issues
            window.scrollTo(window.scrollX + rect.left, window.scrollY + rect.top);

            document.body.removeChild(overlay);
            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            await new Promise(r => setTimeout(r, 150));
            const response = await chrome.runtime.sendMessage({action: 'capture_visible'});

            chrome.runtime.sendMessage({
                action: 'show_result',
                captures: [{
                    dataUrl: response.dataUrl,
                    x: 0,
                    y: 0
                }],
                crop: {
                    x: 0, // After scroll, it's at the top left of viewport
                    y: 0,
                    width: rect.width,
                    height: rect.height
                },
                totalWidth: window.innerWidth,
                totalHeight: window.innerHeight,
                devicePixelRatio: window.devicePixelRatio,
                title: document.title,
                url: window.location.href
            });

            sendResponse({status: 'done'});
        };

        overlay.addEventListener('mousedown', onMouseDown);
    }
})();
