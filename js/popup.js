const extpay = ExtPay('kit');
let isPremium = false;

async function checkStatus() {
    try {
        const user = await extpay.getUser();
        if (user.paid) {
            isPremium = true;
            document.body.classList.add('paid');
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');

            // Remove (PRO) tags
            const proElements = document.querySelectorAll('.pro-feature');
            proElements.forEach(el => {
                el.innerHTML = el.innerHTML.replace('(PRO)', '').trim();
            });
        }
    } catch (e) {
        console.error('ExtPay error:', e);
    }
}

async function getActiveTab() {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    return tab;
}

function updateProgress(percent, text) {
    document.getElementById('progressContainer').classList.remove('hidden');
    document.getElementById('progressBarFill').style.width = percent + '%';
    if (text) document.getElementById('progressStatus').textContent = text;
}

async function injectContentScript(tabId) {
    try {
        await chrome.scripting.executeScript({
            target: {tabId: tabId},
            files: ['js/content.js']
        });
    } catch (e) {
        console.log('Script already injected or failed:', e);
    }
}

document.getElementById('captureVisible').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (tab.url.startsWith('chrome://')) return;

    chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
        chrome.runtime.sendMessage({
            action: 'show_result',
            captures: [{dataUrl: dataUrl, x: 0, y: 0}],
            totalWidth: 0, // Will be handled by image size in result.js
            totalHeight: 0,
            devicePixelRatio: window.devicePixelRatio,
            title: tab.title,
            url: tab.url
        });
        window.close();
    });
});

document.getElementById('captureFullPage').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (tab.url.startsWith('chrome://')) return;

    await injectContentScript(tab.id);

    document.getElementById('status').classList.add('hidden');
    updateProgress(0, 'Starting...');

    chrome.tabs.sendMessage(tab.id, {
        action: 'scroll_and_capture',
        isPremium: isPremium
    });
});

document.getElementById('captureSelection').addEventListener('click', async () => {
    if (!isPremium) {
        extpay.openPaymentPage();
        return;
    }

    const tab = await getActiveTab();
    if (tab.url.startsWith('chrome://')) return;

    await injectContentScript(tab.id);
    chrome.tabs.sendMessage(tab.id, {action: 'start_selection'});
    window.close();
});

chrome.runtime.onMessage.addListener((request) => {
    if (request.action === 'capture_progress') {
        updateProgress(request.percent, request.text);
    }
});

document.getElementById('goPremium').addEventListener('click', () => extpay.openPaymentPage());
document.getElementById('manageSubscription').addEventListener('click', () => extpay.openPaymentPage());

checkStatus();
