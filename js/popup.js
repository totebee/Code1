const extpay = ExtPay('kit');
let isPremium = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        if (user.paid) {
            isPremium = true;
            document.body.classList.add('paid');
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function getTab() {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    return tab;
}

async function ensureContentScript(tabId) {
    try {
        await chrome.scripting.executeScript({
            target: {tabId: tabId},
            files: ['js/content.js']
        });
    } catch (err) {
        console.log('Content script might already be there or injection failed:', err);
    }
}

document.getElementById('captureFullPage').addEventListener('click', async () => {
    const tab = await getTab();
    if (!tab) return;

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    document.getElementById('status').textContent = 'Initializing...';
    document.getElementById('progressContainer').classList.remove('hidden');

    await ensureContentScript(tab.id);

    chrome.tabs.sendMessage(tab.id, {
        action: 'scroll_and_capture',
        isPremium: isPremium
    }, (response) => {
        if (chrome.runtime.lastError) {
            console.error(chrome.runtime.lastError);
            document.getElementById('status').textContent = 'Error. Refresh page and try again.';
            document.getElementById('progressContainer').classList.add('hidden');
        }
    });
});

document.getElementById('captureVisible').addEventListener('click', async () => {
    const tab = await getTab();
    if (!tab) return;

    document.getElementById('status').textContent = 'Capturing visible area...';

    // For visible area, we can often just do it from the background,
    // but we want to go through the same flow to get devicePixelRatio etc.
    await ensureContentScript(tab.id);

    // We can also just use chrome.tabs.captureVisibleTab here for speed
    const [result] = await chrome.scripting.executeScript({
        target: {tabId: tab.id},
        func: () => ({
            devicePixelRatio: window.devicePixelRatio,
            width: window.innerWidth,
            height: window.innerHeight,
            title: document.title,
            url: window.location.href
        })
    });

    chrome.runtime.sendMessage({
        action: 'capture_visible_instant',
        tabId: tab.id,
        pixelRatio: result.result.devicePixelRatio,
        width: result.result.width,
        height: result.result.height,
        title: result.result.title,
        url: result.result.url
    });

    window.close();
});

document.getElementById('captureSelection').addEventListener('click', async () => {
    const tab = await getTab();
    if (!tab) return;

    await ensureContentScript(tab.id);

    chrome.tabs.sendMessage(tab.id, {
        action: 'start_selection',
        isPremium: isPremium
    }, () => {
        window.close();
    });
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'update_progress') {
        const percent = Math.round(request.percent);
        document.getElementById('progressFill').style.width = percent + '%';
        document.getElementById('progressText').textContent = percent + '%';
        document.getElementById('status').textContent = 'Capturing page...';
    }
});

checkUser();
