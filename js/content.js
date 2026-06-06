(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(sendResponse);
            return true;
        } else if (request.action === 'init_area_selection') {
            initAreaSelection(sendResponse);
            return true;
        }
    });

    // --- Sticky Element Handling ---
    let hiddenElements = [];

    function handleStickyElements(hide) {
        if (hide) {
            const allElements = document.querySelectorAll('*');
            allElements.forEach(el => {
                const style = window.getComputedStyle(el);
                const position = style.getPropertyValue('position');
                if (position === 'fixed' || position === 'sticky') {
                    // Only hide if it's likely a header/footer or similar
                    // Basic heuristic: check if it's near top/bottom/sides or has specific tags
                    const isHeader = el.tagName === 'HEADER' || el.tagName === 'NAV';
                    const isFooter = el.tagName === 'FOOTER';

                    if (isHeader || isFooter || position === 'fixed' || position === 'sticky') {
                        hiddenElements.push({el: el, originalVisibility: el.style.visibility});
                        el.style.visibility = 'hidden';
                    }
                }
            });
        } else {
            hiddenElements.forEach(item => {
                item.el.style.visibility = item.originalVisibility;
            });
            hiddenElements = [];
        }
    }

    async function startCapture(sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        // Premium feature: Handle sticky elements
        chrome.runtime.sendMessage({action: 'check_premium'}, async (isPremium) => {
            if (isPremium) {
                handleStickyElements(true);
            }

            let currentScroll = 0;
            const captures = [];

            try {
                while (currentScroll < height) {
                    window.scrollTo(0, currentScroll);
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
                if (isPremium) handleStickyElements(false);
                document.documentElement.style.overflow = originalOverflow;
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
        });
    }

    // --- Selected Area Logic ---
    function initAreaSelection(sendResponse) {
        const overlay = document.createElement('div');
        overlay.id = 'kit-selection-overlay';
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.3);z-index:999999;cursor:crosshair;';

        const selection = document.createElement('div');
        selection.style.cssText = 'position:absolute;border:2px solid #4f46e5;background:rgba(79,70,229,0.1);display:none;';
        overlay.appendChild(selection);

        let startX, startY, isDragging = false;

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

            const x = Math.min(startX, currentX);
            const y = Math.min(startY, currentY);
            const w = Math.abs(currentX - startX);
            const h = Math.abs(currentY - startY);

            selection.style.left = x + 'px';
            selection.style.top = y + 'px';
            selection.style.width = w + 'px';
            selection.style.height = h + 'px';
        };

        const onMouseUp = async (e) => {
            if (!isDragging) return;
            isDragging = false;

            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) {
                sendResponse({status: 'cancelled'});
                return;
            }

            // Capture visible area and then crop
            const response = await chrome.runtime.sendMessage({action: 'capture_visible'});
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
            sendResponse({status: 'done'});
        };

        overlay.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);

        document.body.appendChild(overlay);
    }
})();
