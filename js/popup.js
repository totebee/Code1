const extpay = ExtPay('kit');

async function getActiveTab() {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    return tab;
}

async function injectContentScript(tabId) {
    await chrome.scripting.executeScript({
        target: {tabId: tabId},
        files: ['js/content.js']
    });
}

document.getElementById('captureFullPage').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    document.getElementById('status').textContent = 'Capturing...';

    try {
        await injectContentScript(tab.id);
        const user = await extpay.getUser();
        chrome.tabs.sendMessage(tab.id, {action: 'scroll_and_capture', isPremium: user.paid}, (response) => {
            if (chrome.runtime.lastError) {
                document.getElementById('status').textContent = 'Error. Refresh page and try again.';
            } else {
                window.close();
            }
        });
    } catch (err) {
        document.getElementById('status').textContent = 'Failed to start capture.';
    }
});

document.getElementById('captureVisible').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    chrome.runtime.sendMessage({action: 'capture_visible_and_show', tabTitle: tab.title, tabUrl: tab.url}, () => {
        window.close();
    });
});

document.getElementById('captureSelection').addEventListener('click', async () => {
    const user = await extpay.getUser();
    if (!user.paid) {
        extpay.openPaymentPage();
        return;
    }

    const tab = await getActiveTab();
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    try {
        await injectContentScript(tab.id);
        chrome.tabs.sendMessage(tab.id, {action: 'start_selection'}, (response) => {
            if (chrome.runtime.lastError) {
                document.getElementById('status').textContent = 'Error. Refresh page and try again.';
            } else {
                window.close();
            }
        });
    } catch (err) {
        document.getElementById('status').textContent = 'Failed to start selection.';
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
        document.body.classList.add('paid');
        document.getElementById('goPremium').classList.add('hidden');
        document.getElementById('manageSubscription').classList.remove('hidden');

        const selectionBtn = document.getElementById('captureSelection');
        selectionBtn.textContent = selectionBtn.textContent.replace('(PRO)', '').trim();
    }
});
