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
        const id = 'cap_' + Date.now();
        currentCaptures = {
            id: id,
            captures: request.captures,
            totalWidth: request.totalWidth,
            totalHeight: request.totalHeight,
            devicePixelRatio: request.devicePixelRatio,
            crop: request.crop,
            title: request.title,
            url: request.url,
            timestamp: Date.now()
        };

        // Store in history
        chrome.storage.local.get(['history'], (data) => {
            const history = data.history || [];
            history.unshift({
                id: id,
                title: request.title,
                url: request.url,
                timestamp: Date.now()
            });
            // Keep only last 20
            const newHistory = history.slice(0, 20);

            // Remove old image data from storage if any
            if (history.length > 20) {
                const toRemove = history.slice(20).map(item => item.id);
                chrome.storage.local.remove(toRemove);
            }

            chrome.storage.local.set({
                history: newHistory,
                [id]: currentCaptures
            });
        });

        chrome.tabs.create({url: chrome.runtime.getURL('html/result.html?id=' + id)});
    }

    if (request.action === 'get_captures') {
        const id = request.id;
        if (id) {
            chrome.storage.local.get([id], (data) => {
                sendResponse(data[id]);
            });
            return true;
        } else {
            sendResponse(currentCaptures);
        }
    }
});
