const extpay = ExtPay('kit');
let isPremium = false;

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

        chrome.tabs.sendMessage(tab.id, {
            action: action,
            isPremium: isPremium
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

document.getElementById('captureFullPage').addEventListener('click', () => startCapture('scroll_and_capture'));
document.getElementById('captureVisibleArea').addEventListener('click', () => startCapture('capture_visible_area'));
document.getElementById('captureSelectedArea').addEventListener('click', () => {
    if (!isPremium) {
        extpay.openPaymentPage();
        return;
    }
    startCapture('capture_selected_area');
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

extpay.getUser().then(user => {
    isPremium = user.paid;
    if (isPremium) {
        document.body.classList.add('paid');
        document.getElementById('goPremium').classList.add('hidden');
        document.getElementById('manageSubscription').classList.remove('hidden');
        const selectedBtn = document.getElementById('captureSelectedArea');
        selectedBtn.innerHTML = selectedBtn.innerHTML.replace('(PRO)', '').trim();
    }
});
