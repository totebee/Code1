const extpay = ExtPay('kit');
let isPremium = false;

async function checkStatus() {
    const user = await extpay.getUser();
    isPremium = user.paid;
    if (isPremium) {
        document.getElementById('goPremium').classList.add('hidden');
        document.getElementById('manageSubscription').classList.remove('hidden');

        const selectedBtn = document.getElementById('captureSelected');
        selectedBtn.textContent = selectedBtn.textContent.replace('(PRO)', '').trim();
    }
}

checkStatus();

async function getActiveTab() {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    return tab;
}

async function ensureContentScript(tabId) {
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
        await ensureContentScript(tab.id);
        chrome.tabs.sendMessage(tab.id, {action: 'scroll_and_capture', isPremium}, (response) => {
            if (chrome.runtime.lastError) {
                document.getElementById('status').textContent = 'Error. Refresh page.';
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

    document.getElementById('status').textContent = 'Capturing...';

    try {
        await ensureContentScript(tab.id);
        chrome.tabs.sendMessage(tab.id, {action: 'capture_visible_area', isPremium}, (response) => {
            if (chrome.runtime.lastError) {
                document.getElementById('status').textContent = 'Error. Refresh page.';
            } else {
                window.close();
            }
        });
    } catch (err) {
        document.getElementById('status').textContent = 'Failed to start capture.';
    }
});

document.getElementById('captureSelected').addEventListener('click', async () => {
    if (!isPremium) {
        extpay.openPaymentPage();
        return;
    }

    const tab = await getActiveTab();
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    document.getElementById('status').textContent = 'Initializing selection...';

    try {
        await ensureContentScript(tab.id);
        chrome.tabs.sendMessage(tab.id, {action: 'start_area_selection'}, (response) => {
            if (chrome.runtime.lastError) {
                document.getElementById('status').textContent = 'Error. Refresh page.';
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
