const extpay = ExtPay('kit');

async function checkStatus() {
    const user = await extpay.getUser();
    if (user.paid) {
        document.getElementById('goPremium').classList.add('hidden');
        document.getElementById('manageSubscription').classList.remove('hidden');
        document.querySelectorAll('.premium-badge').forEach(b => b.classList.add('hidden'));
    }
}

async function getActiveTab() {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    return tab;
}

function updateStatus(msg) {
    document.getElementById('status').textContent = msg;
}

async function injectContentScript(tabId) {
    try {
        await chrome.scripting.executeScript({
            target: {tabId: tabId},
            files: ['js/content.js']
        });
    } catch (e) {
        console.log('Script already injected or failed:', e);
    }
}

document.getElementById('captureVisible').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab) return;

    updateStatus('Capturing...');
    chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: [{dataUrl, x: 0, y: 0}],
            totalWidth: tab.width,
            totalHeight: tab.height,
            devicePixelRatio: window.devicePixelRatio, // Note: This might be different from tab's DPR
            title: tab.title,
            url: tab.url
        });
        window.close();
    });
});

document.getElementById('captureFullPage').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab || tab.url.startsWith('chrome://')) {
        updateStatus('Cannot capture this page.');
        return;
    }

    updateStatus('Capturing full page...');
    const user = await extpay.getUser();
    await injectContentScript(tab.id);

    chrome.tabs.sendMessage(tab.id, {
        action: 'scroll_and_capture',
        isPremium: user.paid
    }, () => {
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
    if (!tab || tab.url.startsWith('chrome://')) {
        updateStatus('Cannot capture this page.');
        return;
    }

    updateStatus('Select area on page...');
    await injectContentScript(tab.id);

    chrome.tabs.sendMessage(tab.id, {action: 'capture_selection'}, () => {
        window.close();
    });
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

checkStatus();
