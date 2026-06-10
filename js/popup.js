const extpay = ExtPay('kit');
let userPaid = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');
            document.querySelectorAll('.premium .title').forEach(el => {
                el.textContent = el.textContent.replace('(PRO)', '').trim();
            });
            document.querySelector('.capture-options .premium').classList.remove('premium');
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function injectContentScript(tabId) {
    try {
        await chrome.scripting.executeScript({
            target: {tabId: tabId},
            files: ['js/content.js']
        });
    } catch (err) {
        console.error('Failed to inject content script:', err);
    }
}

document.getElementById('captureVisible').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab) return;

    document.getElementById('status').textContent = 'Capturing...';

    chrome.runtime.sendMessage({action: 'capture_visible'}, (response) => {
        if (response && response.dataUrl) {
            chrome.runtime.sendMessage({
                action: 'show_result',
                captures: [{
                    dataUrl: response.dataUrl,
                    x: 0,
                    y: 0
                }],
                totalWidth: tab.width,
                totalHeight: tab.height,
                devicePixelRatio: 1, // Will be adjusted in result page if needed
                url: tab.url,
                title: tab.title
            });
            window.close();
        }
    });
});

document.getElementById('captureFullPage').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab) return;

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    document.getElementById('status').textContent = 'Capturing...';

    await injectContentScript(tab.id);
    chrome.tabs.sendMessage(tab.id, {
        action: 'scroll_and_capture',
        options: { hideSticky: userPaid, delay: 200 }
    }, (response) => {
        if (chrome.runtime.lastError) {
            document.getElementById('status').textContent = 'Error. Refresh page and try again.';
        } else {
            window.close();
        }
    });
});

document.getElementById('captureSelectedArea').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    if (!tab) return;

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    await injectContentScript(tab.id);
    chrome.tabs.sendMessage(tab.id, {action: 'init_area_selection'}, (response) => {
        if (response && response.status === 'done') {
            window.close();
        }
    });
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

checkUser();
