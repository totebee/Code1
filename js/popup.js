const extpay = ExtPay('kit');
let isPremium = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        isPremium = user.paid;
        if (isPremium) {
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');
            const premiumBtn = document.getElementById('captureSelectedArea');
            premiumBtn.textContent = premiumBtn.textContent.replace('(PRO)', '').trim();
        }
    } catch (e) {
        console.error(e);
    }
}

async function startCapture(action) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    if (action === 'selected' && !isPremium) {
        extpay.openPaymentPage();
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

document.getElementById('captureFullPage').addEventListener('click', () => startCapture('full'));
document.getElementById('captureVisibleArea').addEventListener('click', () => startCapture('visible'));
document.getElementById('captureSelectedArea').addEventListener('click', () => startCapture('selected'));

document.getElementById('goPremium').addEventListener('click', () => extpay.openPaymentPage());
document.getElementById('manageSubscription').addEventListener('click', () => extpay.openPaymentPage());

checkUser();
