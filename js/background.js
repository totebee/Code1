importScripts('ExtPay.js');

const extpay = ExtPay('kit');
extpay.startBackground();

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'capture_visible') {
        chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
            sendResponse({dataUrl: dataUrl});
        });
        return true;
    }

    if (request.action === 'show_result') {
        const pageData = {
            captures: request.captures,
            totalWidth: request.totalWidth,
            totalHeight: request.totalHeight,
            devicePixelRatio: request.devicePixelRatio,
            title: request.title,
            url: request.url,
            crop: request.crop
        };
        chrome.storage.local.set({pageData: pageData}, () => {
            chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
        });
    }

    if (request.action === 'get_captures') {
        chrome.storage.local.get('pageData', (data) => {
            sendResponse(data.pageData);
        });
        return true;
    }
});
