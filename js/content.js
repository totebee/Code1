(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            fullPageCapture(request.isPremium, sendResponse);
            return true;
        } else if (request.action === 'capture_visible') {
            visibleCapture(sendResponse);
            return true;
        } else if (request.action === 'capture_selection') {
            initSelectionCapture(sendResponse);
            return true;
        }
    });

    async function visibleCapture(sendResponse) {
        const width = window.innerWidth;
        const height = window.innerHeight;
        const dpr = window.devicePixelRatio;

        const response = await chrome.runtime.sendMessage({action: 'capture_visible'});

        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: [{dataUrl: response.dataUrl, x: 0, y: 0}],
            totalWidth: width,
            totalHeight: height,
            devicePixelRatio: dpr,
            title: document.title,
            url: window.location.href
        });
        sendResponse({status: 'done'});
    }

    async function fullPageCapture(isPremium, sendResponse) {
        // Trigger lazy loading
        await scrollPage();

        const body = document.body;
        const html = document.documentElement;
        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);
        const viewportHeight = window.innerHeight;
        const dpr = window.devicePixelRatio;

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        // Handle sticky elements if premium
        let stickyElements = [];
        if (isPremium) {
            stickyElements = Array.from(document.querySelectorAll('*')).filter(el => {
                const style = window.getComputedStyle(el);
                return style.position === 'fixed' || style.position === 'sticky';
            }).map(el => ({
                element: el,
                originalVisibility: el.style.visibility
            }));
        }

        const hideSticky = () => stickyElements.forEach(item => item.element.style.visibility = 'hidden');
        const showSticky = () => stickyElements.forEach(item => item.element.style.visibility = item.originalVisibility);

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                await new Promise(resolve => setTimeout(resolve, 300));

                if (isPremium) hideSticky();
                const response = await chrome.runtime.sendMessage({action: 'capture_visible'});
                if (isPremium) showSticky();

                if (response && response.dataUrl) {
                    captures.push({
                        dataUrl: response.dataUrl,
                        x: 0, // Since we scroll, the capture is always of the visible part starting at 0 in viewport
                        y: currentScroll
                    });
                }

                currentScroll += viewportHeight;

                // Report progress
                chrome.runtime.sendMessage({
                    action: 'update_progress',
                    progress: Math.min(currentScroll / height, 1)
                });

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
            window.scrollTo(0, 0);
        }

        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: captures,
            totalWidth: width,
            totalHeight: height,
            devicePixelRatio: dpr,
            title: document.title,
            url: window.location.href
        });

        sendResponse({status: 'done'});
    }

    async function scrollPage() {
        const height = document.documentElement.scrollHeight;
        const step = window.innerHeight;
        for (let i = 0; i < height; i += step) {
            window.scrollTo(0, i);
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        window.scrollTo(0, 0);
        await new Promise(resolve => setTimeout(resolve, 200));
    }

    function initSelectionCapture(sendResponse) {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.3);z-index:999999;cursor:crosshair;';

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
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';
        };

        const onMouseMove = (e) => {
            if (e.buttons !== 1) return;
            const width = Math.abs(e.clientX - startX);
            const height = Math.abs(e.clientY - startY);
            selection.style.width = width + 'px';
            selection.style.height = height + 'px';
            selection.style.left = Math.min(e.clientX, startX) + 'px';
            selection.style.top = Math.min(e.clientY, startY) + 'px';
        };

        const onMouseUp = async (e) => {
            const rect = selection.getBoundingClientRect();
            overlay.remove();

            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            chrome.runtime.sendMessage({action: 'close_popup'});

            // Scroll to selection to make it visible if needed, but here it is already visible in viewport
            // captureVisible capture what is currently on screen
            const response = await chrome.runtime.sendMessage({action: 'capture_visible'});

            chrome.runtime.sendMessage({
                action: 'show_result',
                captures: [{dataUrl: response.dataUrl, x: 0, y: 0}],
                totalWidth: window.innerWidth,
                totalHeight: window.innerHeight,
                devicePixelRatio: window.devicePixelRatio,
                crop: {
                    x: rect.left,
                    y: rect.top,
                    width: rect.width,
                    height: rect.height
                },
                title: document.title,
                url: window.location.href
            });
        };

        overlay.addEventListener('mousedown', onMouseDown);
        overlay.addEventListener('mousemove', onMouseMove);
        overlay.addEventListener('mouseup', onMouseUp);

        sendResponse({status: 'started'});
    }
})();
