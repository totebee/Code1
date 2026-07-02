importScripts('ExtPay.js');

const extpay = ExtPay('kit');
extpay.startBackground();

let currentCaptures = null;

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'delete_capture') {
        chrome.storage.local.get(['captureHistory'], (result) => {
            let history = result.captureHistory || [];
            history = history.filter(item => item.id !== request.id);
            chrome.storage.local.set({captureHistory: history});
            chrome.storage.local.remove(request.id);
            sendResponse({status: 'deleted'});
        });
        return true;
    }

    if (request.action === 'capture_visible') {
        chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
            sendResponse({dataUrl: dataUrl});
        });
        return true;
    }

    if (request.action === 'show_result') {
        const captureId = 'cap_' + Date.now();
        currentCaptures = {
            id: captureId,
            captures: request.captures,
            totalWidth: request.totalWidth,
            totalHeight: request.totalHeight,
            devicePixelRatio: request.devicePixelRatio,
            crop: request.crop,
            title: request.title,
            url: request.url,
            timestamp: new Date().toISOString()
        };

        // Save to history
        chrome.storage.local.get(['captureHistory'], (result) => {
            const history = result.captureHistory || [];
            const newItem = {
                id: captureId,
                title: request.title,
                url: request.url,
                timestamp: currentCaptures.timestamp
            };
            history.unshift(newItem);

            // Keep only last 20
            if (history.length > 20) {
                const removed = history.pop();
                chrome.storage.local.remove(removed.id);
            }

            chrome.storage.local.set({
                captureHistory: history,
                [captureId]: currentCaptures
            });
        });

        chrome.tabs.create({url: chrome.runtime.getURL('html/result.html?id=' + captureId)});
    }

    if (request.action === 'get_captures') {
        if (request.id) {
            chrome.storage.local.get([request.id], (result) => {
                sendResponse(result[request.id]);
            });
            return true;
        }
        sendResponse(currentCaptures);
    }
});
