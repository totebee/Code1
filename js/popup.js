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

            const selectedBtn = document.getElementById('captureSelected');
            selectedBtn.textContent = selectedBtn.textContent.replace('(PRO)', '').trim();
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function getTab() {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    return tab;
}

async function injectContentScript(tabId) {
    try {
        await chrome.scripting.executeScript({
            target: {tabId: tabId},
            files: ['js/content.js']
        });
        return true;
    } catch (err) {
        console.error('Script injection failed:', err);
        return false;
    }
}

async function handleCapture(action) {
    const tab = await getTab();
    if (!tab) return;

    if (tab.url.startsWith('chrome://') || tab.url.startsWith('edge://')) {
        document.getElementById('status').textContent = 'Cannot capture internal pages.';
        return;
    }

    document.getElementById('status').textContent = 'Initializing...';

    const injected = await injectContentScript(tab.id);
    if (!injected) {
        document.getElementById('status').textContent = 'Failed to start. Refresh page.';
        return;
    }

    chrome.tabs.sendMessage(tab.id, {
        action: action,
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

document.getElementById('captureFullPage').addEventListener('click', () => handleCapture('scroll_and_capture'));
document.getElementById('captureVisible').addEventListener('click', () => handleCapture('capture_visible_area'));
document.getElementById('captureSelected').addEventListener('click', () => {
    if (userPaid) {
        handleCapture('capture_selected_area');
    } else {
        extpay.openPaymentPage();
    }
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('manageSubscription').addEventListener('click', () => {
    extpay.openPaymentPage();
});

// History handling
function updateHistoryUI() {
    chrome.storage.local.get(['captureHistory'], (result) => {
        const history = result.captureHistory || [];
        if (history.length > 0) {
            document.getElementById('historyContainer').classList.remove('hidden');
            const list = document.getElementById('historyList');
            list.innerHTML = '';
            history.forEach(item => {
                const li = document.createElement('li');
                li.className = 'history-item';

                const titleSpan = document.createElement('span');
                titleSpan.className = 'title';
                titleSpan.title = item.title;
                titleSpan.textContent = item.title;

                const dateSpan = document.createElement('span');
                dateSpan.className = 'date';
                dateSpan.textContent = new Date(item.timestamp).toLocaleDateString();

                li.appendChild(titleSpan);
                li.appendChild(dateSpan);

                li.onclick = () => {
                    chrome.tabs.create({url: item.resultUrl});
                };
                list.appendChild(li);
            });
        }
    });
}

checkUser().then(updateHistoryUI);
