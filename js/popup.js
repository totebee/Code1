const extpay = ExtPay('kit');
let isPremium = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        isPremium = user.paid;
        if (isPremium) {
            document.body.classList.add('paid');
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');
            const selectionBtn = document.getElementById('captureSelection');
            selectionBtn.textContent = selectionBtn.textContent.replace('(PRO)', '').trim();
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function injectContentScript(tabId) {
    try {
        await chrome.scripting.executeScript({
            target: {tabId: tabId},
            files: ['js/content.js']
        });
    } catch (err) {
        console.error('Failed to inject content script:', err);
    }
}

document.getElementById('captureVisible').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (tab.url.startsWith('chrome://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    chrome.runtime.sendMessage({action: 'capture_visible'}, (response) => {
        if (response && response.dataUrl) {
            chrome.runtime.sendMessage({
                action: 'show_result',
                captures: [{
                    dataUrl: response.dataUrl,
                    x: 0,
                    y: 0
                }],
                totalWidth: tab.width,
                totalHeight: tab.height,
                devicePixelRatio: window.devicePixelRatio, // We should ideally get this from the tab
                title: tab.title,
                url: tab.url
            });
            window.close();
        }
    });
});

document.getElementById('captureFullPage').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (tab.url.startsWith('chrome://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    document.getElementById('status').classList.add('hidden');
    document.getElementById('progressContainer').classList.remove('hidden');

    await injectContentScript(tab.id);

    chrome.tabs.sendMessage(tab.id, {
        action: 'scroll_and_capture',
        isPremium: isPremium
    }, (response) => {
        if (chrome.runtime.lastError) {
            document.getElementById('progressStatus').textContent = 'Error. Refresh page.';
        }
    });
});

document.getElementById('captureSelection').addEventListener('click', async () => {
    if (!isPremium) {
        extpay.openPaymentPage();
        return;
    }

    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    await injectContentScript(tab.id);

    chrome.tabs.sendMessage(tab.id, {
        action: 'start_selection',
        isPremium: isPremium
    }, (response) => {
        window.close();
    });
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

chrome.runtime.onMessage.addListener((request) => {
    if (request.action === 'update_progress') {
        const fill = document.getElementById('progressBarFill');
        const status = document.getElementById('progressStatus');
        if (fill && status) {
            fill.style.width = request.percent + '%';
            status.textContent = `Capturing... ${Math.round(request.percent)}%`;
        }
    }
});

checkUser();
