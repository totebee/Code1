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
            crop: request.crop || null,
            pageTitle: sender.tab ? sender.tab.title : 'Screenshot',
            pageUrl: sender.tab ? sender.tab.url : ''
        };
        chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
        addToHistory(currentCaptures);
    }

    if (request.action === 'get_captures') {
        sendResponse(currentCaptures);
    }
});

async function addToHistory(capture) {
    const historyItem = {
        title: capture.pageTitle,
        url: capture.pageUrl,
        timestamp: new Date().getTime(),
        // We avoid storing large dataUrl in history to not hit storage limits (5MB)
        // but we could store a thumbnail if needed.
    };

    chrome.storage.local.get(['captureHistory'], (result) => {
        let history = result.captureHistory || [];
        history.unshift(historyItem);
        // Keep only last 10
        if (history.length > 10) history = history.slice(0, 10);
        chrome.storage.local.set({captureHistory: history});
    });
}
