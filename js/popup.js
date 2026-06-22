const extpay = ExtPay('kit');

async function handleCapture(action) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (!tab || tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    const user = await extpay.getUser();
    if (action === 'capture_area' && !user.paid) {
        extpay.openPaymentPage();
        return;
    }

    document.getElementById('status').textContent = 'Preparing...';

    try {
        await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            files: ['js/content.js']
        });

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
    } catch (err) {
        console.error(err);
        document.getElementById('status').textContent = 'Failed to start capture.';
    }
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
        document.querySelectorAll('.pro-badge').forEach(b => b.classList.add('hidden'));
    }
});
