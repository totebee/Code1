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
        const id = Date.now().toString();
        currentCaptures = {
            id: id,
            captures: request.captures,
            totalWidth: request.totalWidth,
            totalHeight: request.totalHeight,
            devicePixelRatio: request.devicePixelRatio,
            crop: request.crop,
            title: sender.tab.title,
            url: sender.tab.url
        };

        const storageKey = `capture_${id}`;
        chrome.storage.local.set({ [storageKey]: currentCaptures }, () => {
            chrome.tabs.create({url: chrome.runtime.getURL(`html/result.html?id=${id}`)});

            // Save to history list
            const historyItem = {
                id: id,
                title: sender.tab.title,
                url: sender.tab.url,
                timestamp: Date.now(),
                resultUrl: chrome.runtime.getURL(`html/result.html?id=${id}`)
            };

            chrome.storage.local.get(['captureHistory'], (result) => {
                let history = result.captureHistory || [];
                history.unshift(historyItem);

                // Cleanup old data
                if (history.length > 20) {
                    const toDelete = history.slice(20);
                    toDelete.forEach(item => {
                        chrome.storage.local.remove(`capture_${item.id}`);
                    });
                    history = history.slice(0, 20);
                }

                chrome.storage.local.set({captureHistory: history});
            });
        });
    }

    if (request.action === 'get_captures') {
        if (request.id) {
            chrome.storage.local.get([`capture_${request.id}`], (result) => {
                sendResponse(result[`capture_${request.id}`]);
            });
        } else {
            sendResponse(currentCaptures);
        }
        return true;
    }
});
