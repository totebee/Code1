const extpay = ExtPay('kit');
let isPremium = false;

async function checkUser() {
    const user = await extpay.getUser();
    if (user.paid) {
        isPremium = true;
        document.getElementById('goPremium').classList.add('hidden');
        document.getElementById('manageSubscription').classList.remove('hidden');
        const areaBtn = document.getElementById('captureArea');
        areaBtn.classList.remove('pro-btn');
        areaBtn.classList.add('secondary-btn');
        areaBtn.innerHTML = areaBtn.innerHTML.replace('(PRO)', '').trim();
    }
}

document.getElementById('captureFullPage').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (!tab || tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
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
            action: 'scroll_and_capture',
            isPremium: isPremium
        }, (response) => {
            if (chrome.runtime.lastError) {
                document.getElementById('status').textContent = 'Error. Refresh page and try again.';
            } else {
                window.close();
            }
        });
    } catch (err) {
        document.getElementById('status').textContent = 'Failed to start capture.';
    }
});

document.getElementById('captureArea').addEventListener('click', async () => {
    if (!isPremium) {
        extpay.openPaymentPage();
        return;
    }

    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab || tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    try {
        await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            files: ['js/content.js']
        });

        chrome.tabs.sendMessage(tab.id, {action: 'select_area'}, () => {
            window.close();
        });
    } catch (err) {
        document.getElementById('status').textContent = 'Failed to start selection.';
    }
});

document.getElementById('viewHistory').addEventListener('click', () => {
    chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

checkUser();
