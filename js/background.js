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

    if (request.action === 'capture_visible_instant') {
        chrome.tabs.captureVisibleTab(request.tabId, {format: 'png'}, (dataUrl) => {
            const captureData = {
                captures: [{dataUrl, x: 0, y: 0}],
                totalWidth: request.width,
                totalHeight: request.height,
                devicePixelRatio: request.pixelRatio,
                title: request.title,
                url: request.url,
                id: Date.now().toString()
            };
            saveAndShow(captureData);
        });
    }

    if (request.action === 'capture_selection') {
        chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
            const captureData = {
                captures: [{dataUrl, x: 0, y: 0}],
                totalWidth: request.width,
                totalHeight: request.height,
                devicePixelRatio: request.devicePixelRatio,
                crop: {
                    x: request.x * request.devicePixelRatio,
                    y: request.y * request.devicePixelRatio,
                    w: request.width * request.devicePixelRatio,
                    h: request.height * request.devicePixelRatio
                },
                title: request.title,
                url: request.url,
                id: Date.now().toString()
            };
            saveAndShow(captureData);
        });
    }

    if (request.action === 'show_result') {
        const captureData = {
            captures: request.captures,
            totalWidth: request.totalWidth,
            totalHeight: request.totalHeight,
            devicePixelRatio: request.devicePixelRatio,
            title: request.title,
            url: request.url,
            id: Date.now().toString()
        };
        saveAndShow(captureData);
    }

    if (request.action === 'get_captures') {
        const id = request.id;
        if (id) {
            chrome.storage.local.get(id, (result) => {
                sendResponse(result[id]);
            });
        } else {
            sendResponse(currentCaptures);
        }
        return true;
    }

    if (request.action === 'get_history') {
        chrome.storage.local.get('history', (result) => {
            sendResponse(result.history || []);
        });
        return true;
    }

    if (request.action === 'delete_capture') {
        const id = request.id;
        chrome.storage.local.remove(id);
        chrome.storage.local.get('history', (result) => {
            const history = (result.history || []).filter(item => item.id !== id);
            chrome.storage.local.set({history: history}, () => {
                sendResponse({status: 'deleted'});
            });
        });
        return true;
    }
});

function saveAndShow(data) {
    currentCaptures = data;

    // Save to history
    chrome.storage.local.get('history', (result) => {
        let history = result.history || [];
        const historyItem = {
            id: data.id,
            title: data.title,
            url: data.url,
            date: new Date().toISOString(),
            thumbnail: data.captures[0].dataUrl // Use first segment as thumbnail
        };

        history.unshift(historyItem);
        if (history.length > 20) {
            const removed = history.pop();
            chrome.storage.local.remove(removed.id);
        }

        chrome.storage.local.set({
            history: history,
            [data.id]: data
        }, () => {
            chrome.tabs.create({url: chrome.runtime.getURL('html/result.html?id=' + data.id)});
        });
    });
}
