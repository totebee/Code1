const extpay = ExtPay('kit');
let userPaid = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('userStatus').classList.remove('hidden');
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');
            document.getElementById('captureSelected').textContent = 'Capture Selected Area';
            document.getElementById('captureSelected').classList.remove('premium-btn');
            document.getElementById('captureSelected').classList.add('primary-btn');
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function startCapture(action) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (!tab || tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    if (action === 'capture_selected' && !userPaid) {
        extpay.openPaymentPage();
        return;
    }

    document.getElementById('status').textContent = 'Initialising...';

    try {
        await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            files: ['js/content.js']
        });

        chrome.tabs.sendMessage(tab.id, {action: action, userPaid: userPaid}, (response) => {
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

document.getElementById('captureVisible').addEventListener('click', () => startCapture('capture_visible_area'));
document.getElementById('captureFullPage').addEventListener('click', () => startCapture('capture_full_page'));
document.getElementById('captureSelected').addEventListener('click', () => startCapture('capture_selected'));

document.getElementById('goPremium').addEventListener('click', () => extpay.openPaymentPage());
document.getElementById('manageSubscription').addEventListener('click', () => extpay.openPaymentPage());

checkUser();
