const extpay = ExtPay('kit');

document.getElementById('captureFullPage').addEventListener('click', () => {
    startCapture('scroll_and_capture');
});

document.getElementById('captureVisible').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    document.getElementById('status').textContent = 'Capturing...';

    chrome.runtime.sendMessage({action: 'capture_visible'}, (response) => {
        if (response && response.dataUrl) {
            chrome.runtime.sendMessage({
                action: 'show_result',
                captures: [{dataUrl: response.dataUrl, x: 0, y: 0}],
                totalWidth: tab.width,
                totalHeight: tab.height,
                devicePixelRatio: window.devicePixelRatio, // Note: this might be popup's DPR, but background/content will handle it better
                url: tab.url,
                title: tab.title
            });
            window.close();
        }
    });
});

document.getElementById('captureArea').addEventListener('click', async () => {
    const user = await extpay.getUser();
    if (!user.paid) {
        extpay.openPaymentPage();
        return;
    }
    startCapture('init_area_selection');
});

async function startCapture(action) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    document.getElementById('status').textContent = 'Initialising...';

    try {
        await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            files: ['js/content.js']
        });

        chrome.tabs.sendMessage(tab.id, {action: action}, (response) => {
            if (chrome.runtime.lastError) {
                console.error(chrome.runtime.lastError);
                document.getElementById('status').textContent = 'Error. Refresh page and try again.';
            } else {
                window.close();
            }
        });
    } catch (err) {
        console.error(err);
        document.getElementById('status').textContent = 'Failed to start capture.';
    }
}

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

extpay.getUser().then(user => {
    if (user.paid) {
        document.getElementById('goPremium').classList.add('hidden');
        document.getElementById('manageSubscription').classList.remove('hidden');
    }
});
