const extpay = ExtPay('kit');
let userPaid = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');
            document.getElementById('premiumBadge').classList.remove('hidden');
            document.getElementById('captureSelected').innerHTML = '<span class="icon">✂️</span> Selected Area';
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function injectAndSendMessage(action, params = {}) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://') || tab.url.startsWith('about:')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    document.getElementById('status').textContent = 'Initialising...';

    try {
        await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            files: ['js/content.js']
        });

        chrome.tabs.sendMessage(tab.id, {action, isPremium: userPaid, ...params}, (response) => {
            if (chrome.runtime.lastError) {
                console.error(chrome.runtime.lastError);
                document.getElementById('status').textContent = 'Error. Refresh page and try again.';
            } else if (response && response.status === 'cancelled') {
                document.getElementById('status').textContent = 'Ready to capture';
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

document.getElementById('captureVisible').addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    const devicePixelRatio = await chrome.scripting.executeScript({
        target: {tabId: tab.id},
        func: () => window.devicePixelRatio
    }).then(res => res[0].result);

    const title = tab.title;
    const url = tab.url;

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
                devicePixelRatio: devicePixelRatio,
                url: url,
                title: title
            });
            window.close();
        }
    });
});

document.getElementById('captureSelected').addEventListener('click', () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    injectAndSendMessage('init_selection');
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

checkUser();
