const extpay = ExtPay('kit');
let isPremium = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        if (user.paid) {
            isPremium = true;
            document.body.classList.add('paid');
            document.getElementById('manageSubscription').classList.remove('hidden');

            // Remove (PRO) from labels
            const selectedBtnText = document.querySelector('#captureSelectedArea .text');
            if (selectedBtnText) {
                selectedBtnText.textContent = 'Capture Selection';
            }
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function injectAndSendMessage(tabId, message) {
    try {
        await chrome.scripting.executeScript({
            target: {tabId: tabId},
            files: ['js/content.js']
        });
        chrome.tabs.sendMessage(tabId, message);
    } catch (err) {
        console.error('Injection failed', err);
        document.getElementById('status').textContent = 'Error: Cannot capture this page.';
    }
}

document.getElementById('captureFullPage').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab) return;

    document.getElementById('status').textContent = 'Capturing full page...';
    await injectAndSendMessage(tab.id, {
        action: 'scroll_and_capture',
        isPremium: isPremium
    });
    window.close();
});

document.getElementById('captureVisibleArea').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab) return;

    document.getElementById('status').textContent = 'Capturing visible area...';
    await injectAndSendMessage(tab.id, {
        action: 'capture_visible_area'
    });
    window.close();
});

document.getElementById('captureSelectedArea').addEventListener('click', async () => {
    if (!isPremium) {
        extpay.openPaymentPage();
        return;
    }

    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab) return;

    document.getElementById('status').textContent = 'Select area on page...';
    await injectAndSendMessage(tab.id, {
        action: 'start_selection_capture'
    });
    window.close();
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

checkUser();
