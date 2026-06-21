const extpay = ExtPay('kit');

async function checkUserStatus() {
    try {
        const user = await extpay.getUser();
        if (user.paid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');

            const selectedBtn = document.getElementById('captureSelected');
            selectedBtn.querySelector('.title').textContent = 'Selected Area';
            selectedBtn.classList.remove('premium-feature');
        }
    } catch (e) {
        console.error(e);
    }
}

async function getActiveTab() {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    return tab;
}

function updateStatus(msg) {
    document.getElementById('status').textContent = msg;
}

async function injectContentScript(tabId) {
    try {
        await chrome.scripting.executeScript({
            target: {tabId: tabId},
            files: ['js/content.js']
        });
    } catch (err) {
        console.error('Failed to inject script:', err);
    }
}

document.getElementById('captureVisible').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        updateStatus('Cannot capture internal pages.');
        return;
    }

    updateStatus('Capturing visible area...');
    chrome.runtime.sendMessage({action: 'capture_visible_only'}, () => {
        window.close();
    });
});

document.getElementById('captureFullPage').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        updateStatus('Cannot capture internal pages.');
        return;
    }

    updateStatus('Starting full page capture...');
    await injectContentScript(tab.id);

    const user = await extpay.getUser();
    chrome.tabs.sendMessage(tab.id, {
        action: 'scroll_and_capture',
        isPremium: user.paid
    }, (response) => {
        if (chrome.runtime.lastError) {
            updateStatus('Error. Please refresh the page.');
        } else {
            window.close();
        }
    });
});

document.getElementById('captureSelected').addEventListener('click', async () => {
    const user = await extpay.getUser();
    if (!user.paid) {
        extpay.openPaymentPage();
        return;
    }

    const tab = await getActiveTab();
    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        updateStatus('Cannot capture internal pages.');
        return;
    }

    updateStatus('Select area on page...');
    await injectContentScript(tab.id);
    chrome.tabs.sendMessage(tab.id, {action: 'start_area_selection'}, () => {
        window.close();
    });
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

checkUserStatus();
