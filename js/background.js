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
            tabTitle: request.tabTitle,
            tabUrl: request.tabUrl,
            crop: request.crop
        };
        chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
    }

    if (request.action === 'capture_visible_and_show') {
        chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
            currentCaptures = {
                captures: [{
                    dataUrl: dataUrl,
                    x: 0,
                    y: 0
                }],
                totalWidth: 0, // Will be set by img.width in result.js if not provided
                totalHeight: 0,
                devicePixelRatio: 1, // Already scaled in captureVisibleTab
                tabTitle: request.tabTitle,
                tabUrl: request.tabUrl,
                crop: request.crop
            };
            chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
            sendResponse({status: 'done'});
        });
        return true;
    }

    if (request.action === 'get_captures') {
        sendResponse(currentCaptures);
    }
});
