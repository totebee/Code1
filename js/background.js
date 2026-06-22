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
            crop: request.crop,
            title: sender.tab.title,
            url: sender.tab.url,
            timestamp: Date.now()
        };

        saveToHistory(currentCaptures);

        chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
    }

    if (request.action === 'get_captures') {
        sendResponse(currentCaptures);
    }
});

async function saveToHistory(captureData) {
    const { history } = await chrome.storage.local.get({ history: [] });
    // Don't store the actual images in history to save space, just metadata
    const metadata = {
        title: captureData.title,
        url: captureData.url,
        timestamp: captureData.timestamp
    };

    const newHistory = [metadata, ...history].slice(0, 10);
    await chrome.storage.local.set({ history: newHistory });
}
