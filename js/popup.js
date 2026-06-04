const extpay = ExtPay('kit');

async function prepareScript(tabId) {
    try {
        await chrome.scripting.executeScript({
            target: {tabId: tabId},
            files: ['js/content.js']
        });
        return true;
    } catch (err) {
        console.error(err);
        return false;
    }
}

document.getElementById('captureFullPage').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (tab.url.startsWith('chrome://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    document.getElementById('status').textContent = 'Capturing...';
    if (await prepareScript(tab.id)) {
        chrome.tabs.sendMessage(tab.id, {action: 'scroll_and_capture'}, () => window.close());
    } else {
        document.getElementById('status').textContent = 'Failed to start capture.';
    }
});

document.getElementById('captureArea').addEventListener('click', async () => {
    const user = await extpay.getUser();
    if (!user.paid) {
        extpay.openPaymentPage();
        return;
    }

    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (tab.url.startsWith('chrome://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    if (await prepareScript(tab.id)) {
        chrome.tabs.sendMessage(tab.id, {action: 'start_area_selection'}, () => window.close());
    }
});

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
