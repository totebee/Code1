const extpay = ExtPay('kit');
let userPaid = false;

async function checkUser() {
    const user = await extpay.getUser();
    userPaid = user.paid;
    if (userPaid) {
        document.body.classList.add('paid');
        document.getElementById('goPremium').classList.add('hidden');
        document.getElementById('manageSubscription').classList.remove('hidden');
        document.querySelectorAll('.premium-feature').forEach(el => {
            el.textContent = el.textContent.replace('(PRO)', '').trim();
            el.classList.remove('secondary-btn');
            el.classList.add('primary-btn');
        });
    }
}

checkUser();

async function getActiveTab() {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    return tab;
}

function updateStatus(msg, isError = false) {
    const statusEl = document.getElementById('status');
    statusEl.textContent = msg;
    statusEl.style.color = isError ? '#ef4444' : '#6b7280';
}

function updateProgress(percent) {
    const container = document.getElementById('progressContainer');
    const bar = document.getElementById('progressBar');
    container.classList.remove('hidden');
    bar.style.width = percent + '%';
    if (percent >= 100) {
        setTimeout(() => container.classList.add('hidden'), 500);
    }
}

document.getElementById('captureVisible').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab) return;

    updateStatus('Capturing...');

    // For visible area, we can just ask background to capture
    chrome.runtime.sendMessage({action: 'capture_visible'}, (response) => {
        if (response && response.dataUrl) {
            // Get viewport dimensions from content script
            chrome.scripting.executeScript({
                target: {tabId: tab.id},
                func: () => ({
                    w: window.innerWidth,
                    h: window.innerHeight,
                    dpr: window.devicePixelRatio
                })
            }, (results) => {
                const {w, h, dpr} = results[0].result;
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{dataUrl: response.dataUrl, x: 0, y: 0}],
                    totalWidth: w,
                    totalHeight: h,
                    devicePixelRatio: dpr
                });
                window.close();
            });
        } else {
            updateStatus('Capture failed', true);
        }
    });
});

document.getElementById('captureFullPage').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab || tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        updateStatus('Cannot capture internal pages.', true);
        return;
    }

    updateStatus('Initializing...');

    try {
        await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            files: ['js/content.js']
        });

        chrome.tabs.sendMessage(tab.id, {
            action: 'scroll_and_capture',
            isPremium: userPaid
        });

        // Listen for progress updates
        chrome.runtime.onMessage.addListener(function progressListener(msg) {
            if (msg.action === 'update_progress') {
                updateProgress(msg.percent);
                updateStatus(`Capturing... ${msg.percent}%`);
            }
            if (msg.action === 'show_result') {
                chrome.runtime.onMessage.removeListener(progressListener);
                window.close();
            }
        });

    } catch (err) {
        console.error(err);
        updateStatus('Failed to start capture.', true);
    }
});

document.getElementById('captureSelection').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const tab = await getActiveTab();
    if (!tab) return;

    try {
        await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            files: ['js/content.js']
        });

        chrome.tabs.sendMessage(tab.id, {action: 'start_selection'});
        window.close();
    } catch (err) {
        console.error(err);
        updateStatus('Failed to start selection.', true);
    }
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});
