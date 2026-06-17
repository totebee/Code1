(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    let isPremium = false;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        isPremium = request.isPremium || false;
        if (request.action === 'scroll_and_capture') {
            startCapture(sendResponse);
            return true; // Keep message channel open
        } else if (request.action === 'select_area') {
            startSelection(sendResponse);
            return true;
        }
    });

    const stickySelectors = "header, footer, nav, [class*='sticky'], [class*='fixed'], [id*='sticky'], [id*='fixed']";
    let hiddenElements = [];

    function hideStickyElements() {
        if (!isPremium) return;
        const elements = document.querySelectorAll(stickySelectors);
        elements.forEach(el => {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                hiddenElements.push({el: el, originalVisibility: el.style.visibility});
                el.style.visibility = 'hidden';
            }
        });
    }

    function showStickyElements() {
        hiddenElements.forEach(item => {
            item.el.style.visibility = item.originalVisibility;
        });
        hiddenElements = [];
    }

    async function startSelection(sendResponse) {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.3);z-index:999999;cursor:crosshair;';

        const selection = document.createElement('div');
        selection.style.cssText = 'position:absolute;border:2px dashed #fff;background:rgba(255,255,255,0.2);display:none;pointer-events:none;';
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

            overlay.onmousemove = (e) => {
                const curX = e.clientX;
                const curY = e.clientY;
                const width = Math.abs(curX - startX);
                const height = Math.abs(curY - startY);
                selection.style.width = width + 'px';
                selection.style.height = height + 'px';
                selection.style.left = Math.min(startX, curX) + 'px';
                selection.style.top = Math.min(startY, curY) + 'px';
            };
        };

        overlay.onmouseup = async (e) => {
            overlay.onmousedown = null;
            overlay.onmousemove = null;
            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width > 2 && rect.height > 2) {
                // Scroll to selection
                const scrollX = rect.left + window.scrollX;
                const scrollY = rect.top + window.scrollY;
                window.scrollTo(scrollX, scrollY);

                // Wait for scroll to finish
                await new Promise(r => setTimeout(r, 200));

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
                        totalWidth: rect.width,
                        totalHeight: rect.height,
                        devicePixelRatio: window.devicePixelRatio,
                        title: document.title,
                        url: window.location.href,
                        crop: {
                            x: 0,
                            y: 0,
                            width: rect.width,
                            height: rect.height
                        }
                    });
                }
                sendResponse({status: 'done'});
            } else {
                sendResponse({status: 'cancelled'});
            }
        };
    }

    async function startCapture(sendResponse) {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        // Hide scrollbars
        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        hideStickyElements();

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                // Wait for any lazy-loaded content or animations
                await new Promise(resolve => setTimeout(resolve, 200));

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
                    // Make sure we capture the very bottom even if it's less than a full viewport
                    currentScroll = height - viewportHeight;
                    if (currentScroll < 0) currentScroll = 0;

                    // If we already captured this, break
                    if (captures.some(c => c.y === currentScroll)) break;
                } else if (currentScroll >= height) {
                    break;
                }
            }
        } catch (error) {
            console.error('Capture failed:', error);
        } finally {
            showStickyElements();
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
})();
