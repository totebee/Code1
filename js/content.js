(function() {
    if (window.hasScreenshotScript) return;
    window.hasScreenshotScript = true;

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'scroll_and_capture') {
            startCapture(request.isPremium, sendResponse);
            return true;
        }
        if (request.action === 'start_selection') {
            startSelection(request.isPremium);
            sendResponse({status: 'started'});
        }
    });

    async function preScroll() {
        const height = document.documentElement.scrollHeight;
        const viewportHeight = window.innerHeight;
        let current = 0;

        while (current < height) {
            window.scrollTo(0, current);
            await new Promise(resolve => setTimeout(resolve, 50));
            current += viewportHeight;
        }
        window.scrollTo(0, 0);
        await new Promise(resolve => setTimeout(resolve, 300));
    }

    function getStickyElements() {
        const sticky = [];
        const all = document.querySelectorAll('*');
        for (const el of all) {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' || style.position === 'sticky') {
                sticky.push({
                    element: el,
                    originalVisibility: el.style.visibility
                });
            }
        }
        return sticky;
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

        let stickyElements = [];
        if (isPremium) {
            stickyElements = getStickyElements();
        }

        let currentScroll = 0;
        const captures = [];

        try {
            while (currentScroll < height) {
                window.scrollTo(0, currentScroll);

                // Hide sticky elements for subsequent captures
                if (isPremium && currentScroll > 0) {
                    stickyElements.forEach(s => s.element.style.visibility = 'hidden');
                }

                await new Promise(resolve => setTimeout(resolve, 250));

                const response = await chrome.runtime.sendMessage({
                    action: 'capture_visible',
                    scrollX: window.scrollX,
                    scrollY: window.scrollY
                });

                if (response && response.dataUrl) {
                    captures.push({
                        dataUrl: response.dataUrl,
                        x: window.scrollX,
                        y: window.scrollY
                    });
                }

                currentScroll += viewportHeight;

                // Update progress
                const percent = Math.min(100, (currentScroll / height) * 100);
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
            if (isPremium) {
                stickyElements.forEach(s => s.element.style.visibility = s.originalVisibility);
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

    function startSelection(isPremium) {
        const overlay = document.createElement('div');
        overlay.style.cssText = `
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0,0,0,0.3); z-index: 999999; cursor: crosshair;
        `;

        const selection = document.createElement('div');
        selection.style.cssText = `
            position: absolute; border: 2px solid #2563eb; background: rgba(37, 99, 235, 0.1);
            display: none; pointer-events: none;
        `;

        overlay.appendChild(selection);
        document.body.appendChild(overlay);

        let startX, startY;
        let isDragging = false;

        overlay.onmousedown = (e) => {
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            selection.style.display = 'block';
            selection.style.left = startX + 'px';
            selection.style.top = startY + 'px';
            selection.style.width = '0px';
            selection.style.height = '0px';
        };

        overlay.onmousemove = (e) => {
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

        overlay.onmouseup = async (e) => {
            isDragging = false;
            const rect = selection.getBoundingClientRect();
            document.body.removeChild(overlay);

            if (rect.width < 5 || rect.height < 5) return;

            // Wait a bit for overlay to disappear
            await new Promise(r => setTimeout(r, 100));

            chrome.runtime.sendMessage({
                action: 'capture_selection',
                x: rect.left,
                y: rect.top,
                width: rect.width,
                height: rect.height,
                devicePixelRatio: window.devicePixelRatio,
                title: document.title,
                url: window.location.href
            });
        };

        overlay.onkeydown = (e) => {
            if (e.key === 'Escape') {
                document.body.removeChild(overlay);
            }
        };

        // Ensure overlay can catch escape key
        overlay.tabIndex = 0;
        overlay.focus();
    }
})();
