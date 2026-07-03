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
        const captureId = 'cap_' + Date.now();
        const captureData = {
            id: captureId,
            captures: request.captures,
            totalWidth: request.totalWidth,
            totalHeight: request.totalHeight,
            devicePixelRatio: request.devicePixelRatio,
            title: request.title,
            url: request.url,
            timestamp: Date.now(),
            crop: request.crop || null
        };

        // Save full data
        const storageObj = {};
        storageObj[captureId] = captureData;

        chrome.storage.local.set(storageObj, () => {
            // Update history list (metadata only to save space in some contexts, but here we'll just store IDs)
            chrome.storage.local.get(['history'], (result) => {
                let history = result.history || [];
                history.unshift({
                    id: captureId,
                    title: request.title,
                    url: request.url,
                    timestamp: captureData.timestamp
                });

                if (history.length > MAX_HISTORY) {
                    const removed = history.pop();
                    chrome.storage.local.remove(removed.id);
                }

                chrome.storage.local.set({history: history}, () => {
                    chrome.tabs.create({url: chrome.runtime.getURL('html/result.html?id=' + captureId)});
                });
            });
        });
        return true;
    }

    if (request.action === 'get_captures') {
        const id = request.id;
        if (id) {
            chrome.storage.local.get([id], (result) => {
                sendResponse(result[id]);
            });
        } else {
            // Fallback for old way if needed, but we prefer ID
            sendResponse(null);
        }
        return true;
    }

    if (request.action === 'delete_capture') {
        const id = request.id;
        chrome.storage.local.remove(id, () => {
            chrome.storage.local.get(['history'], (result) => {
                let history = result.history || [];
                history = history.filter(item => item.id !== id);
                chrome.storage.local.set({history: history}, () => {
                    sendResponse({success: true});
                });
            });
        });
        return true;
    }
});
