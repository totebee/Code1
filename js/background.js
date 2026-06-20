importScripts('ExtPay.js');

const extpay = ExtPay('kit');
extpay.startBackground();

let currentCaptures = null;

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'capture_visible') {
        chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
            sendResponse({dataUrl: dataUrl});
        });
        return true;
    }

    if (request.action === 'show_result') {
        currentCaptures = {
            captures: request.captures,
            totalWidth: request.totalWidth,
            totalHeight: request.totalHeight,
            devicePixelRatio: request.devicePixelRatio,
            title: request.title,
            url: request.url,
            crop: request.crop
        };

        saveToHistory({
            title: request.title,
            url: request.url,
            date: new Date().toISOString()
        });

        chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
    }

    if (request.action === 'get_captures') {
        sendResponse(currentCaptures);
    }
});

function saveToHistory(item) {
    chrome.storage.local.get(['history'], (result) => {
        let history = result.history || [];
        history.unshift(item);
        if (history.length > 10) history = history.slice(0, 10);
        chrome.storage.local.set({history: history});
    });
}
