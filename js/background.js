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
            crop: request.crop || null,
            title: request.title || 'Screenshot',
            url: request.url || '',
            timestamp: Date.now()
        };

        // Store the full capture data
        chrome.storage.local.set({ [captureId]: captureData }, () => {
            // Update history list (just metadata)
            chrome.storage.local.get(['captureHistory'], (result) => {
                let history = result.captureHistory || [];

                // Add new to beginning
                history.unshift({
                    id: captureId,
                    title: captureData.title,
                    url: captureData.url,
                    timestamp: captureData.timestamp
                });

                // Prune history
                if (history.length > MAX_HISTORY) {
                    const removed = history.splice(MAX_HISTORY);
                    // Remove actual data for pruned items
                    const removedIds = removed.map(item => item.id);
                    chrome.storage.local.remove(removedIds);
                }

                chrome.storage.local.set({ captureHistory: history }, () => {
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
            // Fallback for when ID is not provided, though we should always provide it now
            sendResponse(null);
        }
        return true;
    }

    if (request.action === 'get_history') {
        chrome.storage.local.get(['captureHistory'], (result) => {
            sendResponse(result.captureHistory || []);
        });
        return true;
    }

    if (request.action === 'delete_capture') {
        const id = request.id;
        chrome.storage.local.remove([id], () => {
            chrome.storage.local.get(['captureHistory'], (result) => {
                let history = result.captureHistory || [];
                history = history.filter(item => item.id !== id);
                chrome.storage.local.set({ captureHistory: history }, () => {
                    sendResponse({status: 'deleted'});
                });
            });
        });
        return true;
    }
});
