const extpay = ExtPay('kit');
let isPremium = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        isPremium = user.paid;
        if (isPremium) {
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');
            document.querySelectorAll('.pro-badge').forEach(b => b.remove());
        }
    } catch (e) {
        console.error(e);
    }
}

document.getElementById('captureFullPage').addEventListener('click', async () => {
    startCapture('scroll_and_capture');
});

document.getElementById('captureVisible').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    document.getElementById('status').textContent = 'Capturing...';

    const [{result: dpr}] = await chrome.scripting.executeScript({
        target: {tabId: tab.id},
        func: () => window.devicePixelRatio
    });

    chrome.runtime.sendMessage({action: 'capture_visible'}, (response) => {
        if (response && response.dataUrl) {
            chrome.runtime.sendMessage({
                action: 'show_result',
                captures: [{dataUrl: response.dataUrl, x: 0, y: 0}],
                totalWidth: tab.width,
                totalHeight: tab.height,
                devicePixelRatio: dpr
            });
            window.close();
        }
    });
});

document.getElementById('captureSelection').addEventListener('click', async () => {
    if (!isPremium) {
        extpay.openPaymentPage();
        return;
    }
    startCapture('start_selection_capture');
});

async function startCapture(action) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    document.getElementById('status').textContent = 'Capturing...';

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

checkUser();
