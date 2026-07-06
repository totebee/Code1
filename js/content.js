(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    let isPremiumUser = false;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            isPremiumUser = request.isPremium;
            startFullPageCapture();
        } else if (request.action === 'start_selection') {
            startSelection();
        }
    });

    async function startFullPageCapture() {
        const body = document.body;
        const html = document.documentElement;

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        const viewportHeight = window.innerHeight;
        const viewportWidth = window.innerWidth;

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        // Handle sticky elements for premium users
        let stickyElements = [];
        if (isPremiumUser) {
            stickyElements = Array.from(document.querySelectorAll('*')).filter(el => {
                const style = window.getComputedStyle(el);
                return style.position === 'fixed' || style.position === 'sticky';
            }).map(el => ({
                element: el,
                originalVisibility: el.style.visibility
            }));
        }

        let currentScroll = 0;
        const captures = [];

        try {
            // Lazy load trigger
            for (let y = 0; y < height; y += viewportHeight) {
                window.scrollTo(0, y);
                await new Promise(r => setTimeout(r, 50));
            }

            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);

                // Hide sticky elements except for the first capture if desired,
                // but usually better to hide them after first or just hide them during all but one.
                // For "professional" look, we hide them during scrolling captures and show only on the first segment or hide entirely.
                if (isPremiumUser && currentScroll > 0) {
                    stickyElements.forEach(s => s.element.style.visibility = 'hidden');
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

                // Restore visibility for next scroll if needed or keep hidden

                currentScroll += viewportHeight;

                const percent = Math.min(100, Math.round((currentScroll / height) * 100));
                chrome.runtime.sendMessage({action: 'update_progress', percent: percent});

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
            stickyElements.forEach(s => s.element.style.visibility = s.originalVisibility);
        }

        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: captures,
            totalWidth: width,
            totalHeight: height,
            devicePixelRatio: window.devicePixelRatio
        });
    }

    function startSelection() {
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
        };

        overlay.onmousemove = (e) => {
            if (e.buttons !== 1) return;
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

        overlay.onmouseup = async (e) => {
            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) return;

            // Wait a bit for overlay to disappear
            await new Promise(r => setTimeout(r, 100));

            const response = await chrome.runtime.sendMessage({action: 'capture_visible'});
            if (response && response.dataUrl) {
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{
                        dataUrl: response.dataUrl,
                        x: 0,
                        y: 0,
                        crop: {
                            x: rect.left,
                            y: rect.top,
                            w: rect.width,
                            h: rect.height
                        }
                    }],
                    totalWidth: rect.width,
                    totalHeight: rect.height,
                    devicePixelRatio: window.devicePixelRatio
                });
            }
        };

        window.addEventListener('keydown', function escListener(e) {
            if (e.key === 'Escape') {
                if (document.body.contains(overlay)) {
                    document.body.removeChild(overlay);
                }
                window.removeEventListener('keydown', escListener);
            }
        });
    }
})();
