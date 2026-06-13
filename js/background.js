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
        const pageData = {
            captures: request.captures,
            totalWidth: request.totalWidth,
            totalHeight: request.totalHeight,
            devicePixelRatio: request.devicePixelRatio,
            url: request.url,
            title: request.title,
            crop: request.crop
        };
        chrome.storage.local.set({ 'pageData': pageData }, () => {
            chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
        });
    }

    if (request.action === 'get_page_data') {
        chrome.storage.local.get('pageData', (result) => {
            sendResponse(result.pageData);
        });
        return true;
    }

    if (request.action === 'get_captures') {
        // Fallback for old way or explicit request
        chrome.storage.local.get('pageData', (result) => {
            sendResponse(result.pageData);
        });
        return true;
    }
});
