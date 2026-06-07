const extpay = ExtPay('kit');
let userPaid = false;

async function checkTab(tab) {
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return false;
    }
    return true;
}

async function injectScript(tabId) {
    try {
        await chrome.scripting.executeScript({
            target: {tabId: tabId},
            files: ['js/content.js']
        });
        return true;
    } catch (err) {
        console.error(err);
        document.getElementById('status').textContent = 'Failed to start capture.';
        return false;
    }
}

document.getElementById('captureVisible').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!await checkTab(tab)) return;

    chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: [{dataUrl: dataUrl, x: 0, y: 0}],
            totalWidth: tab.width, // Approximate or get from content
            totalHeight: tab.height,
            devicePixelRatio: 1, // Will be corrected in result page if needed
            url: tab.url,
            title: tab.title
        });
        window.close();
    });
});

document.getElementById('captureFullPage').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!await checkTab(tab)) return;

    document.getElementById('status').textContent = 'Capturing...';

    if (await injectScript(tab.id)) {
        chrome.tabs.sendMessage(tab.id, {
            action: 'scroll_and_capture',
            isPremium: userPaid
        }, (response) => {
            if (chrome.runtime.lastError) {
                console.error(chrome.runtime.lastError);
                document.getElementById('status').textContent = 'Error. Refresh page.';
            } else {
                window.close();
            }
        });
    }
});

document.getElementById('captureArea').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!await checkTab(tab)) return;

    if (await injectScript(tab.id)) {
        chrome.tabs.sendMessage(tab.id, {action: 'start_area_selection'}, () => {
            window.close();
        });
    }
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

extpay.getUser().then(user => {
    userPaid = user.paid;
    if (userPaid) {
        document.getElementById('goPremium').classList.add('hidden');
        document.getElementById('manageSubscription').classList.remove('hidden');
        document.getElementById('captureArea').textContent = document.getElementById('captureArea').textContent.replace('(PRO)', '').trim();
    }
});
