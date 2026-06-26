const extpay = ExtPay('kit');
let userPaid = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.body.classList.add('paid');
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('manageSubscription').classList.remove('hidden');
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function updateHistory() {
    chrome.runtime.sendMessage({action: 'get_history'}, (history) => {
        const list = document.getElementById('historyList');
        if (!history || history.length === 0) {
            list.innerHTML = '<li class="empty-msg">No captures yet</li>';
            return;
        }

        list.innerHTML = history.map(item => `
            <li class="history-item">
                <span class="title" title="${item.title}">${item.title}</span>
                <span class="meta">${new Date(item.timestamp).toLocaleString()}</span>
            </li>
        `).join('');
    });
}

document.getElementById('captureFullPage').addEventListener('click', () => {
    capture('full');
});

document.getElementById('captureVisible').addEventListener('click', () => {
    capture('visible');
});

document.getElementById('captureSelection').addEventListener('click', () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    capture('selection');
});

async function capture(type) {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Internal page error';
        return;
    }

    document.getElementById('status').textContent = 'Initializing...';

    try {
        // Ensure content script is injected
        await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            files: ['js/content.js']
        });

        if (type === 'selection') {
            chrome.tabs.sendMessage(tab.id, {action: 'start_selection'});
            window.close();
        } else if (type === 'visible') {
            const response = await chrome.runtime.sendMessage({action: 'capture_visible'});
            chrome.runtime.sendMessage({
                action: 'show_result',
                captures: [{
                    dataUrl: response.dataUrl,
                    x: 0,
                    y: 0
                }],
                totalWidth: tab.width, // Rough estimate
                totalHeight: tab.height,
                devicePixelRatio: window.devicePixelRatio,
                pageData: {
                    title: tab.title,
                    url: tab.url
                }
            });
            window.close();
        } else {
            chrome.tabs.sendMessage(tab.id, {
                action: 'scroll_and_capture',
                isPremium: userPaid
            });
            window.close();
        }
    } catch (err) {
        console.error(err);
        document.getElementById('status').textContent = 'Injection failed';
    }
}

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

checkUser();
updateHistory();
