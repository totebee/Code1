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
            title: request.title || 'Screenshot',
            url: request.url || ''
        };

        // Save to history
        saveToHistory(currentCaptures);

        chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
    }

    if (request.action === 'get_captures') {
        sendResponse(currentCaptures);
    }
});

async function saveToHistory(capture) {
    const historyItem = {
        id: Date.now(),
        title: capture.title,
        url: capture.url,
        timestamp: new Date().toISOString(),
        // We don't store the full image in history to save space,
        // but in a real extension we might store a thumbnail.
        // For this implementation, we'll just store metadata.
    };

    chrome.storage.local.get(['captureHistory'], (result) => {
        let history = result.captureHistory || [];
        history.unshift(historyItem);
        if (history.length > 20) history.pop();
        chrome.storage.local.set({captureHistory: history});
    });
}
