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
            pageTitle: request.pageTitle,
            pageUrl: request.pageUrl,
            crop: request.crop
        };

        chrome.storage.local.set({ pageData: pageData }, () => {
            chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
        });
        return false;
    }

    if (request.action === 'get_page_data') {
        chrome.storage.local.get(['pageData'], (result) => {
            sendResponse(result.pageData);
        });
        return true;
    }
});
