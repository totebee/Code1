importScripts('ExtPay.js');

const extpay = ExtPay('kit');
extpay.startBackground();

let currentCaptureData = null;

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'capture_visible_tab') {
        chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
            sendResponse({dataUrl: dataUrl});
        });
        return true;
    }

    if (request.action === 'show_result') {
        const captureId = Date.now().toString();
        currentCaptureData = {
            id: captureId,
            captures: request.captures,
            crop: request.crop,
            totalWidth: request.totalWidth,
            totalHeight: request.totalHeight,
            devicePixelRatio: request.devicePixelRatio,
            title: request.title,
            url: request.url,
            timestamp: new Date().toISOString()
        };

        // Store in history
        chrome.storage.local.get(['captureHistory'], (result) => {
            let history = result.captureHistory || [];
            // Remove the images from history items to save space, store them separately if needed
            // Actually, for simplicity, we'll store metadata in history and full data in a separate key
            const metadata = { ...currentCaptureData, captures: null };
            history.unshift(metadata);
            if (history.length > 20) {
                const removed = history.pop();
                chrome.storage.local.remove(`capture_${removed.id}`);
            }
            chrome.storage.local.set({
                captureHistory: history,
                [`capture_${captureId}`]: currentCaptureData
            });
        });

        chrome.tabs.create({url: chrome.runtime.getURL(`html/result.html?id=${captureId}`)});
    }

    if (request.action === 'get_captures') {
        if (request.id) {
            chrome.storage.local.get([`capture_${request.id}`], (result) => {
                sendResponse(result[`capture_${request.id}`]);
            });
            return true;
        } else {
            sendResponse(currentCaptureData);
        }
    }

    if (request.action === 'get_history') {
        chrome.storage.local.get(['captureHistory'], (result) => {
            sendResponse(result.captureHistory || []);
        });
        return true;
    }

    if (request.action === 'delete_capture') {
        chrome.storage.local.get(['captureHistory'], (result) => {
            let history = result.captureHistory || [];
            history = history.filter(h => h.id !== request.id);
            chrome.storage.local.set({ captureHistory: history });
            chrome.storage.local.remove(`capture_${request.id}`);
            sendResponse({status: 'deleted'});
        });
        return true;
    }
});
