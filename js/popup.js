const extpay = ExtPay('kit');
let userPaid = false;

async function updateUI() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');
            document.getElementById('proBadge').classList.remove('hidden');
            document.querySelectorAll('.pro-label').forEach(el => el.classList.add('hidden'));
        }
    } catch (e) {
        console.error('Error fetching user:', e);
    }
}

async function injectAndCapture(action) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture browser internal pages.';
        return;
    }

    document.getElementById('status').textContent = 'Preparing...';

    try {
        await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            files: ['js/content.js']
        });

        if (action === 'capture_visible') {
            document.getElementById('status').textContent = 'Capturing...';
            chrome.runtime.sendMessage({
                action: 'capture_visible'
            }, (response) => {
                chrome.runtime.sendMessage({
                    action: 'show_result',
                    captures: [{
                        dataUrl: response.dataUrl,
                        x: 0,
                        y: 0
                    }],
                    totalWidth: tab.width,
                    totalHeight: tab.height,
                    devicePixelRatio: window.devicePixelRatio,
                    pageTitle: tab.title,
                    pageUrl: tab.url
                });
                window.close();
            });
        } else if (action === 'scroll_and_capture') {
            document.getElementById('status').textContent = 'Capturing...';
            chrome.tabs.sendMessage(tab.id, {
                action: 'scroll_and_capture',
                isPremium: userPaid
            }, () => {
                window.close();
            });
        } else if (action === 'start_selection') {
            if (!userPaid) {
                extpay.openPaymentPage();
                return;
            }
            chrome.tabs.sendMessage(tab.id, {action: 'start_selection'}, () => {
                window.close();
            });
        }
    } catch (err) {
        console.error(err);
        document.getElementById('status').textContent = 'Error: Refresh page and try again.';
    }
}

document.getElementById('captureVisible').addEventListener('click', () => injectAndCapture('capture_visible'));
document.getElementById('captureFullPage').addEventListener('click', () => injectAndCapture('scroll_and_capture'));
document.getElementById('captureArea').addEventListener('click', () => injectAndCapture('start_selection'));

document.getElementById('goPremium').addEventListener('click', () => extpay.openPaymentPage());
document.getElementById('manageSubscription').addEventListener('click', () => extpay.openPaymentPage());

updateUI();
