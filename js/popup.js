const extpay = ExtPay('kit');
let userPaid = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');
            const selectionBtn = document.getElementById('captureSelection');
            selectionBtn.innerHTML = selectionBtn.innerHTML.replace('(PRO)', '').trim();
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

checkUser();

async function startCapture(action) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (!tab || tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    if (action === 'capture_selection' && !userPaid) {
        extpay.openPaymentPage();
        return;
    }

    document.getElementById('status').textContent = 'Initializing...';

    try {
        await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            files: ['js/content.js']
        });

        chrome.tabs.sendMessage(tab.id, {action: action, isPremium: userPaid}, (response) => {
            if (chrome.runtime.lastError) {
                console.error(chrome.runtime.lastError);
                document.getElementById('status').textContent = 'Error. Refresh page and try again.';
            } else {
                if (action === 'capture_selection') {
                    document.getElementById('status').textContent = 'Select area on page...';
                } else if (action === 'capture_visible') {
                    window.close();
                }
                // For scroll_and_capture, we keep it open to show progress
            }
        });
    } catch (err) {
        console.error(err);
        document.getElementById('status').textContent = 'Failed to start capture.';
    }
}

document.getElementById('captureVisible').addEventListener('click', () => startCapture('capture_visible'));
document.getElementById('captureFullPage').addEventListener('click', () => startCapture('scroll_and_capture'));
document.getElementById('captureSelection').addEventListener('click', () => startCapture('capture_selection'));

chrome.runtime.onMessage.addListener((request) => {
    if (request.action === 'update_progress') {
        const progress = Math.round(request.progress * 100);
        document.getElementById('progressContainer').classList.remove('hidden');
        document.getElementById('progressBar').style.width = progress + '%';
        document.getElementById('status').textContent = `Capturing... ${progress}%`;
    }
    if (request.action === 'close_popup') {
        window.close();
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
