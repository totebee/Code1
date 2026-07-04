importScripts('ExtPay.js');

const extpay = ExtPay('kit');
extpay.startBackground();

const MAX_HISTORY = 20;

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'capture_visible') {
        chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
            sendResponse({dataUrl: dataUrl});
        });
        return true;
    }

    if (request.action === 'show_result') {
        saveCapture(request).then(id => {
            chrome.tabs.create({url: chrome.runtime.getURL(`html/result.html?id=${id}`)});
        });
    }

    if (request.action === 'get_captures') {
        chrome.storage.local.get([request.id], (result) => {
            sendResponse(result[request.id]);
        });
        return true;
    }

    if (request.action === 'get_history') {
        chrome.storage.local.get(['history'], (result) => {
            sendResponse(result.history || []);
        });
        return true;
    }

    if (request.action === 'delete_capture') {
        chrome.storage.local.get(['history'], (result) => {
            let history = result.history || [];
            history = history.filter(item => item.id !== request.id);
            chrome.storage.local.set({history: history});
            chrome.storage.local.remove(request.id);
        });
    }
});

async function saveCapture(data) {
    const id = 'cap_' + Date.now();
    const captureData = {
        id: id,
        captures: data.captures,
        totalWidth: data.totalWidth,
        totalHeight: data.totalHeight,
        devicePixelRatio: data.devicePixelRatio,
        title: data.title,
        url: data.url,
        timestamp: Date.now()
    };

    const historyItem = {
        id: id,
        title: data.title,
        url: data.url,
        timestamp: captureData.timestamp,
        thumbnail: data.captures[0].dataUrl // Use first segment as thumbnail
    };

    const result = await chrome.storage.local.get(['history']);
    let history = result.history || [];
    history.unshift(historyItem);

    if (history.length > MAX_HISTORY) {
        const removed = history.pop();
        chrome.storage.local.remove(removed.id);
    }

    await chrome.storage.local.set({
        [id]: captureData,
        history: history
    });

    return id;
}
