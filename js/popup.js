const extpay = ExtPay('kit');

async function ensureContentScriptInjected(tabId) {
    try {
        await chrome.scripting.executeScript({
            target: {tabId: tabId},
            files: ['js/content.js']
        });
        return true;
    } catch (err) {
        console.error('Infection failed:', err);
        return false;
    }
}

async function handleCapture(action) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    const user = await extpay.getUser();
    if (action === 'capture_selected_area' && !user.paid) {
        extpay.openPaymentPage();
        return;
    }

    document.getElementById('status').textContent = 'Capturing...';

    const injected = await ensureContentScriptInjected(tab.id);
    if (!injected) {
        document.getElementById('status').textContent = 'Failed to start capture.';
        return;
    }

    chrome.tabs.sendMessage(tab.id, {
        action: action,
        isPremium: user.paid
    }, (response) => {
        if (chrome.runtime.lastError) {
            console.error(chrome.runtime.lastError);
            document.getElementById('status').textContent = 'Error. Refresh page and try again.';
        } else {
            window.close();
        }
    });
}

document.getElementById('captureFullPage').addEventListener('click', () => handleCapture('scroll_and_capture'));
document.getElementById('captureVisible').addEventListener('click', () => handleCapture('capture_visible_area'));
document.getElementById('captureArea').addEventListener('click', () => handleCapture('capture_selected_area'));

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
