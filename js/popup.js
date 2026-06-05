const extpay = ExtPay('kit');

async function checkStatus() {
    const user = await extpay.getUser();
    if (user.paid) {
        document.getElementById('goPremium').classList.add('hidden');
        document.getElementById('manageSubscription').classList.remove('hidden');
    }
}

document.getElementById('captureFullPage').addEventListener('click', async () => {
    capture('full');
});

document.getElementById('captureVisible').addEventListener('click', async () => {
    capture('visible');
});

document.getElementById('captureArea').addEventListener('click', async () => {
    const user = await extpay.getUser();
    if (!user.paid) {
        extpay.openPaymentPage();
        return;
    }
    capture('area');
});

async function capture(type) {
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

        const user = await extpay.getUser();

        if (type === 'area') {
            chrome.tabs.sendMessage(tab.id, {action: 'init_area_capture'}, (response) => {
                if (chrome.runtime.lastError) {
                    document.getElementById('status').textContent = 'Error. Refresh page.';
                } else {
                    window.close();
                }
            });
        } else if (type === 'visible') {
             chrome.runtime.sendMessage({action: 'capture_visible'}, (response) => {
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{dataUrl: response.dataUrl, x: 0, y: 0}],
                    totalWidth: tab.width,
                    totalHeight: tab.height,
                    devicePixelRatio: window.devicePixelRatio,
                    url: tab.url,
                    title: tab.title
                });
                window.close();
             });
        } else {
            chrome.tabs.sendMessage(tab.id, {
                action: 'scroll_and_capture',
                options: { handleSticky: user.paid }
            }, (response) => {
                if (chrome.runtime.lastError) {
                    document.getElementById('status').textContent = 'Error. Refresh page.';
                } else {
                    window.close();
                }
            });
        }
    } catch (err) {
        console.error(err);
        document.getElementById('status').textContent = 'Failed to start.';
    }
}

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

checkStatus();
