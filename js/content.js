(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    let stickyElements = [];

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startFullPageCapture(sendResponse);
            return true;
        }
        if (request.action === 'capture_visible_area') {
            startVisibleCapture(sendResponse);
            return true;
        }
        if (request.action === 'capture_selection') {
            startSelectionCapture(sendResponse);
            return true;
        }
    });

    function findStickyElements() {
        const sticky = [];
        // Only check common sticky tags or elements with fixed/sticky position
        const tags = ['header', 'footer', 'nav'];
        tags.forEach(tag => {
            document.querySelectorAll(tag).forEach(el => {
                const style = window.getComputedStyle(el);
                if (style.position === 'fixed' || style.position === 'sticky') {
                    sticky.push({ element: el, originalVisibility: el.style.visibility });
                }
            });
        });

        // Also check elements with explicit fixed/sticky positioning that aren't those tags
        document.querySelectorAll('*').forEach(el => {
            if (tags.includes(el.tagName.toLowerCase())) return;
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                if (el.id && el.id.startsWith('kit-screenshot-')) return;
                sticky.push({ element: el, originalVisibility: el.style.visibility });
            }
        });
        return sticky;
    }

    function setStickyVisibility(visible) {
        stickyElements.forEach(item => {
            item.element.style.visibility = visible ? item.originalVisibility : 'hidden';
        });
    }

    async function startFullPageCapture(sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        stickyElements = findStickyElements();

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                setStickyVisibility(currentScroll === 0);

                await new Promise(resolve => setTimeout(resolve, 200));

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
            setStickyVisibility(true);
            document.documentElement.style.overflow = originalOverflow;
            window.scrollTo(0, 0);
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
                devicePixelRatio: window.devicePixelRatio,
                url: window.location.href,
                title: document.title
            });
        }
        sendResponse({status: 'done'});
    }

    function startSelectionCapture(sendResponse) {
        const overlay = document.createElement('div');
        overlay.id = 'kit-screenshot-selection-overlay';
        overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.3);
            z-index: 2147483647;
            cursor: crosshair;
        `;

        const selection = document.createElement('div');
        selection.id = 'kit-screenshot-selection-area';
        selection.style.cssText = `
            position: absolute;
            border: 2px solid #4f46e5;
            background: rgba(79, 70, 229, 0.1);
            display: none;
        `;

        const helpText = document.createElement('div');
        helpText.style.cssText = `
            position: absolute;
            top: 20px;
            left: 50%;
            transform: translateX(-50%);
            background: white;
            padding: 8px 16px;
            border-radius: 20px;
            font-family: sans-serif;
            font-size: 14px;
            box-shadow: 0 4px 6px rgba(0,0,0,0.1);
            pointer-events: none;
        `;
        helpText.textContent = 'Drag to select area. Press Esc to cancel.';

        overlay.appendChild(selection);
        overlay.appendChild(helpText);
        document.body.appendChild(overlay);

        let startX, startY;
        let isDragging = false;

        const onMouseDown = (e) => {
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';
        };

        const onMouseMove = (e) => {
            if (!isDragging) return;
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

        const onMouseUp = async (e) => {
            if (!isDragging) return;
            isDragging = false;

            const rect = selection.getBoundingClientRect();
            if (rect.width < 5 || rect.height < 5) {
                selection.style.display = 'none';
                return;
            }

            document.body.removeChild(overlay);

            // Wait for overlay to disappear
            await new Promise(resolve => setTimeout(resolve, 100));

            const response = await chrome.runtime.sendMessage({
                action: 'capture_visible'
            });

            if (response && response.dataUrl) {
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{
                        dataUrl: response.dataUrl,
                        x: 0, // Relative to viewport
                        y: 0
                    }],
                    totalWidth: window.innerWidth,
                    totalHeight: window.innerHeight,
                    devicePixelRatio: window.devicePixelRatio,
                    crop: {
                        x: rect.left,
                        y: rect.top,
                        width: rect.width,
                        height: rect.height
                    },
                    url: window.location.href,
                    title: document.title
                });
            }
        };

        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                document.body.removeChild(overlay);
                window.removeEventListener('keydown', onKeyDown);
            }
        };

        overlay.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
        window.addEventListener('keydown', onKeyDown);

        sendResponse({status: 'started'});
    }

})();
