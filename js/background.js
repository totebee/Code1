importScripts('ExtPay.js');

const extpay = ExtPay('kit');
extpay.startBackground();

let currentCaptures = null;

async function saveToHistory(captureData) {
    const {history = []} = await chrome.storage.local.get('history');
    const user = await extpay.getUser();
    const limit = user.paid ? 20 : 5;

    const id = Date.now().toString();
    const newItem = {
        id: id,
        timestamp: Date.now(),
        title: captureData.title || 'Screenshot',
        url: captureData.url || '',
        width: captureData.totalWidth,
        height: captureData.totalHeight
    };

    history.unshift(newItem);

    // Keep only the limit
    const removed = history.splice(limit);
    for (const item of removed) {
        await chrome.storage.local.remove(`capture_${item.id}`);
    }

    await chrome.storage.local.set({history});
    await chrome.storage.local.set({[`capture_${id}`]: captureData});

    return id;
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'capture_visible') {
        chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
            sendResponse({dataUrl: dataUrl});
        });
        return true;
    }

    if (request.action === 'show_result') {
        const captureData = {
            captures: request.captures,
            totalWidth: request.totalWidth,
            totalHeight: request.totalHeight,
            devicePixelRatio: request.devicePixelRatio,
            title: sender.tab.title,
            url: sender.tab.url,
            isSelection: request.isSelection || false
        };

        saveToHistory(captureData).then(id => {
            chrome.tabs.create({url: chrome.runtime.getURL(`html/result.html?id=${id}`)});
        });
    }

    if (request.action === 'get_captures') {
        const url = new URL(sender.tab.url);
        const id = url.searchParams.get('id');
        if (id) {
            chrome.storage.local.get(`capture_${id}`, (result) => {
                sendResponse(result[`capture_${id}`]);
            });
            return true;
        } else {
            sendResponse(null);
        }
    }

    if (request.action === 'delete_capture') {
        chrome.storage.local.get('history', (result) => {
            const history = result.history || [];
            const newHistory = history.filter(item => item.id !== request.id);
            chrome.storage.local.set({history: newHistory});
            chrome.storage.local.remove(`capture_${request.id}`);
        });
    }
});
