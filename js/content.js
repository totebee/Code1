(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium);
        } else if (request.action === 'start_selection') {
            startSelection();
        }
    });

    async function startCapture(isPremium) {
        const body = document.body;
        const html = document.documentElement;

        // Pre-scroll to trigger lazy loading
        const initialScroll = window.scrollY;
        const totalHeight = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const viewportHeight = window.innerHeight;

        // Quick pre-scroll
        for (let i = 0; i < totalHeight; i += viewportHeight) {
            window.scrollTo(0, i);
            await new Promise(r => setTimeout(r, 50));
        }
        window.scrollTo(0, initialScroll);
        await new Promise(r => setTimeout(r, 200));

        const height = Math.max(body.scrollHeight, body.offsetHeight, html.clientHeight, html.scrollHeight, html.offsetHeight);
        const width = Math.max(body.scrollWidth, body.offsetWidth, html.clientWidth, html.scrollWidth, html.offsetWidth);

        // Sticky element handling (Premium)
        const stickyElements = [];
        if (isPremium) {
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
        }

        const originalOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);
                await new Promise(resolve => setTimeout(resolve, 300));

                // Hide sticky elements except on the first scroll position or if we want to handle them differently
                // Actually, for full page, usually we hide them after the first shot or just hide all to avoid duplicates
                if (isPremium && currentScroll > 0) {
                    stickyElements.forEach(item => item.element.style.visibility = 'hidden');
                }

                const response = await chrome.runtime.sendMessage({action: 'capture_visible'});

                if (response && response.dataUrl) {
                    captures.push({
                        dataUrl: response.dataUrl,
                        x: 0, // Since we are scrolling and capturing the full viewport
                        y: currentScroll
                    });
                }

                // Restore visibility for a moment if needed, but usually we keep hidden until end

                const percent = Math.min(100, Math.round((currentScroll / height) * 100));
                chrome.runtime.sendMessage({
                    action: 'capture_progress',
                    percent: percent,
                    text: `Capturing ${percent}%`
                });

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
                stickyElements.forEach(item => item.element.style.visibility = item.originalVisibility);
            }
            window.scrollTo(0, initialScroll);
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
    }

    function startSelection() {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.3);z-index:999999;cursor:crosshair;';

        const selection = document.createElement('div');
        selection.style.cssText = 'position:absolute;border:2px solid #2563eb;background:rgba(37,99,235,0.1);display:none;';

        overlay.appendChild(selection);
        document.body.appendChild(overlay);

        let startX, startY;
        let isDrawing = false;

        const onMouseDown = (e) => {
            isDrawing = true;
            startX = e.clientX;
            startY = e.clientY;
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
            selection.style.display = 'block';
        };

        const onMouseMove = (e) => {
            if (!isDrawing) return;
            const currentX = e.clientX;
            const currentY = e.clientY;

            const left = Math.min(startX, currentX);
            const top = Math.min(startY, currentY);
            const w = Math.abs(currentX - startX);
            const h = Math.abs(currentY - startY);

            selection.style.left = left + 'px';
            selection.style.top = top + 'px';
            selection.style.width = w + 'px';
            selection.style.height = h + 'px';
        };

        const onMouseUp = async (e) => {
            if (!isDrawing) return;
            isDrawing = false;

            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) return;

            // Scroll to the selection to capture it
            const scrollX = window.scrollX;
            const scrollY = window.scrollY;

            // Capture visible part
            chrome.runtime.sendMessage({action: 'capture_visible'}, (response) => {
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{dataUrl: response.dataUrl, x: 0, y: 0}],
                    totalWidth: window.innerWidth,
                    totalHeight: window.innerHeight,
                    devicePixelRatio: window.devicePixelRatio,
                    title: document.title,
                    url: window.location.href,
                    crop: {
                        x: rect.left,
                        y: rect.top,
                        width: rect.width,
                        height: rect.height
                    }
                });
            });
        };

        overlay.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);

        // Escape to cancel
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                document.body.removeChild(overlay);
                window.removeEventListener('keydown', onKeyDown);
            }
        };
        window.addEventListener('keydown', onKeyDown);
    }
})();
