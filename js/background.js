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
            pageData: request.pageData
        };

        // Save to history (only metadata)
        chrome.storage.local.get(['history'], (result) => {
            let history = result.history || [];
            const newEntry = {
                id: Date.now(),
                title: request.pageData.title,
                url: request.pageData.url,
                timestamp: new Date().toISOString()
            };
            history.unshift(newEntry);
            history = history.slice(0, 10); // Keep last 10
            chrome.storage.local.set({history: history});
        });

        chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
    }

    if (request.action === 'get_captures') {
        sendResponse(currentCaptures);
    }

    if (request.action === 'get_history') {
        chrome.storage.local.get(['history'], (result) => {
            sendResponse(result.history || []);
        });
        return true;
    }
});
