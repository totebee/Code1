const extpay = ExtPay('kit');
let isPremium = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        if (user.paid) {
            isPremium = true;
            document.body.classList.add('paid');
            document.getElementById('manageSubscription').classList.remove('hidden');
            const selectionBtn = document.getElementById('captureSelection');
            selectionBtn.querySelector('.title').textContent = 'Capture Selection';
            selectionBtn.querySelector('.subtitle').textContent = 'Drag to select area';
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function startCapture(action) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://') || tab.url.startsWith('about:')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    if (action === 'capture_selection' && !isPremium) {
        extpay.openPaymentPage();
        return;
    }

    document.getElementById('status').textContent = 'Initialising...';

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
document.getElementById('captureVisibleArea').addEventListener('click', () => startCapture('capture_visible_only'));
document.getElementById('captureSelection').addEventListener('click', () => startCapture('capture_selection'));

document.getElementById('goPremium').addEventListener('click', () => extpay.openPaymentPage());
document.getElementById('manageSubscription').addEventListener('click', () => extpay.openPaymentPage());
document.getElementById('viewHistory').addEventListener('click', () => {
    chrome.tabs.create({url: chrome.runtime.getURL('html/result.html?view=history')});
});

checkUser();
