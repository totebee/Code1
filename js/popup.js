const extpay = ExtPay('kit');
let userPaid = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');
            document.getElementById('proBadge').classList.remove('hidden');
            document.querySelectorAll('.premium-feature').forEach(el => {
                el.classList.remove('premium-feature');
                el.title = '';
            });
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function handleCapture(action) {
    if (action === 'capture_area' && !userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (!tab || tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    document.getElementById('status').textContent = 'Initialising...';

    try {
        await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            files: ['js/content.js']
        });

        chrome.tabs.sendMessage(tab.id, {action: action}, (response) => {
            if (chrome.runtime.lastError) {
                console.error(chrome.runtime.lastError);
                document.getElementById('status').textContent = 'Error. Refresh page and try again.';
            } else {
                if (response && response.status === 'done') {
                    window.close();
                } else if (response && response.status === 'cancelled') {
                    document.getElementById('status').textContent = 'Capture cancelled.';
                }
            }
        });
    } catch (err) {
        console.error(err);
        document.getElementById('status').textContent = 'Failed to start capture.';
    }
}

document.getElementById('captureFullPage').addEventListener('click', () => handleCapture('scroll_and_capture'));
document.getElementById('captureVisibleArea').addEventListener('click', () => handleCapture('capture_visible'));
document.getElementById('captureSelectedArea').addEventListener('click', () => handleCapture('capture_area'));

document.getElementById('goPremium').addEventListener('click', () => extpay.openPaymentPage());
document.getElementById('manageSubscription').addEventListener('click', () => extpay.openPaymentPage());

checkUser();
