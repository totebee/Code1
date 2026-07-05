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
            title: request.title,
            url: request.url,
            crop: request.crop
        };
        chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
    }

    if (request.action === 'get_captures') {
        sendResponse(currentCaptures);
    }

    if (request.action === 'delete_capture') {
        chrome.storage.local.get({history: []}, (result) => {
            const history = result.history.filter(item => item.id !== request.id);
            chrome.storage.local.set({history: history});
            chrome.storage.local.remove('cap_' + request.id);
        });
    }
});
