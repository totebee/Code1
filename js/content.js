(function() {
    if (window.hasKitScreenshotScript) return;
    window.hasKitScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'capture_visible_area') {
            captureVisibleArea();
        } else if (request.action === 'capture_full_page') {
            captureFullPage(request.userPaid);
        } else if (request.action === 'capture_selected') {
            initAreaSelection();
        }
        sendResponse({status: 'started'});
        return true;
    });

    async function captureVisibleArea() {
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
                totalWidth: window.innerWidth,
                totalHeight: window.innerHeight,
                devicePixelRatio: window.devicePixelRatio
            });
        }
    }

    async function captureFullPage(userPaid) {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        // Find and hide sticky/fixed elements
        const stickyElements = [];
        const allElements = document.querySelectorAll('*');
        for (const el of allElements) {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                stickyElements.push({
                    element: el,
                    originalVisibility: el.style.visibility
                });
            }
        }

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);

                // Hide sticky elements except on the first scroll (Premium Feature)
                if (currentScroll > 0 && userPaid) {
                    stickyElements.forEach(item => item.element.style.visibility = 'hidden');
                }

                await new Promise(resolve => setTimeout(resolve, 300));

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
            console.error('Full page capture failed:', error);
        } finally {
            document.documentElement.style.overflow = originalOverflow;
            stickyElements.forEach(item => item.element.style.visibility = item.originalVisibility);
            window.scrollTo(0, 0);
        }

        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: captures,
            totalWidth: width,
            totalHeight: height,
            devicePixelRatio: window.devicePixelRatio
        });
    }

    function initAreaSelection() {
        const overlay = document.createElement('div');
        overlay.id = 'kit-selection-overlay';
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.3);z-index:999999;cursor:crosshair;';

        const selection = document.createElement('div');
        selection.style.cssText = 'position:absolute;border:2px solid #4f46e5;background:rgba(79,70,229,0.1);display:none;';
        overlay.appendChild(selection);

        let startX, startY, isDragging = false;

        overlay.onmousedown = (e) => {
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';
        };

        overlay.onmousemove = (e) => {
            if (!isDragging) return;
            const currentX = e.clientX;
            const currentY = e.clientY;

            const left = Math.min(startX, currentX);
            const top = Math.min(startY, currentY);
            const width = Math.abs(currentX - startX);
            const height = Math.abs(currentY - startY);

            selection.style.left = left + 'px';
            selection.style.top = top + 'px';
            selection.style.width = width + 'px';
            selection.style.height = height + 'px';
        };

        overlay.onmouseup = async (e) => {
            isDragging = false;
            const rect = selection.getBoundingClientRect();
            overlay.remove();

            if (rect.width < 5 || rect.height < 5) return;

            // Wait for overlay to be removed
            await new Promise(resolve => setTimeout(resolve, 50));

            const response = await chrome.runtime.sendMessage({
                action: 'capture_visible'
            });

            if (response && response.dataUrl) {
                // We need to crop this in the result page or background.
                // Simplest: pass crop info to show_result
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
                    devicePixelRatio: window.devicePixelRatio
                });
            }
        };

        document.body.appendChild(overlay);

        // Escape to cancel
        const escHandler = (e) => {
            if (e.key === 'Escape') {
                overlay.remove();
                document.removeEventListener('keydown', escHandler);
            }
        };
        document.addEventListener('keydown', escHandler);
    }
})();
