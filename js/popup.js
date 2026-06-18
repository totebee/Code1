const extpay = ExtPay('kit');

async function handleCapture(action) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (!tab) return;

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://') || tab.url.startsWith('about:')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    const user = await extpay.getUser();

    // Lock selection capture behind premium
    if (action === 'capture_selection' && !user.paid) {
        extpay.openPaymentPage();
        return;
    }

    document.getElementById('status').textContent = 'Initialising...';

    try {
        // Inject content script if not already there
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
                // If it's a direct capture, the background script will open the result tab.
                // For selection, we might wait for the user to select.
                if (action !== 'capture_selection') {
                    window.close();
                } else {
                    document.getElementById('status').textContent = 'Select area on page';
                }
            }
        });
    } catch (err) {
        console.error(err);
        document.getElementById('status').textContent = 'Failed to start capture.';
    }
}

document.getElementById('captureFullPage').addEventListener('click', () => handleCapture('scroll_and_capture'));
document.getElementById('captureVisible').addEventListener('click', () => handleCapture('capture_visible_only'));
document.getElementById('captureSelection').addEventListener('click', () => handleCapture('capture_selection'));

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

        const selectionBtn = document.getElementById('captureSelection');
        selectionBtn.innerHTML = selectionBtn.innerHTML.replace('(PRO)', '<span class="paid-badge">PRO</span>');
    }
});
