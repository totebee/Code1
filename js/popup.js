const extpay = ExtPay('kit');
let isPremium = false;

async function checkStatus() {
    const user = await extpay.getUser();
    if (user.paid) {
        isPremium = true;
        document.getElementById('goPremium').classList.add('hidden');
        document.getElementById('manageSubscription').classList.remove('hidden');
        const premiumBtn = document.getElementById('captureArea');
        premiumBtn.textContent = premiumBtn.textContent.replace('(PRO)', '').trim();
        premiumBtn.classList.remove('premium-feature');
    }
}

async function injectAndSendMessage(action) {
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

        chrome.tabs.sendMessage(tab.id, {action: action, isPremium: isPremium}, (response) => {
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

document.getElementById('captureFullPage').addEventListener('click', () => {
    injectAndSendMessage('scroll_and_capture');
});

document.getElementById('captureArea').addEventListener('click', () => {
    if (!isPremium) {
        extpay.openPaymentPage();
        return;
    }
    injectAndSendMessage('select_area');
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

checkStatus();
