const extpay = ExtPay('kit');

async function getIsPremium() {
    try {
        const user = await extpay.getUser();
        return user.paid;
    } catch (e) {
        return false;
    }
}

document.getElementById('captureFullPage').addEventListener('click', async () => {
    capture('scroll_and_capture');
});

document.getElementById('captureVisible').addEventListener('click', async () => {
    capture('capture_visible_instant');
});

document.getElementById('captureSelection').addEventListener('click', async () => {
    const isPremium = await getIsPremium();
    if (!isPremium) {
        extpay.openPaymentPage();
        return;
    }
    capture('start_selection');
});

async function capture(action) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    const isPremium = await getIsPremium();
    document.getElementById('status').textContent = 'Processing...';

    if (action === 'capture_visible_instant') {
        const results = await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            func: () => window.devicePixelRatio
        });
        const dpr = results[0].result || 1;

        const response = await chrome.runtime.sendMessage({action: 'capture_visible'});
        if (response && response.dataUrl) {
            chrome.runtime.sendMessage({
                action: 'show_result',
                captures: [{dataUrl: response.dataUrl, x: 0, y: 0}],
                totalWidth: tab.width,
                totalHeight: tab.height,
                devicePixelRatio: dpr,
                title: tab.title,
                url: tab.url
            });
            window.close();
        }
        return;
    }

    try {
        await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            files: ['js/content.js']
        });

        chrome.tabs.sendMessage(tab.id, {action: action, isPremium: isPremium}, (response) => {
            if (chrome.runtime.lastError) {
                console.error(chrome.runtime.lastError);
                document.getElementById('status').textContent = 'Error. Refresh page and try again.';
            } else {
                if (action === 'scroll_and_capture') {
                    // Show progress maybe? For now just keep open until show_result is called
                    document.getElementById('status').textContent = 'Capturing full page...';
                } else {
                    window.close();
                }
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
        document.body.classList.add('paid');
        document.getElementById('goPremium').classList.add('hidden');
        document.getElementById('manageSubscription').classList.remove('hidden');
    }
});
