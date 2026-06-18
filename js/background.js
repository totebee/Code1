importScripts('ExtPay.js');

const extpay = ExtPay('kit');
extpay.startBackground();

let currentPageData = null;

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'capture_visible') {
        chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
            sendResponse({dataUrl: dataUrl});
        });
        return true;
    }

    if (request.action === 'show_result') {
        currentPageData = {
            captures: request.captures,
            totalWidth: request.totalWidth,
            totalHeight: request.totalHeight,
            devicePixelRatio: request.devicePixelRatio,
            crop: request.crop || null,
            tabInfo: sender.tab ? {
                title: sender.tab.title,
                url: sender.tab.url
            } : null
        };

        // Save to storage as backup and for the result page to fetch
        chrome.storage.local.set({ pageData: currentPageData }, () => {
            chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
        });
    }

    if (request.action === 'get_page_data') {
        if (currentPageData) {
            sendResponse(currentPageData);
        } else {
            chrome.storage.local.get(['pageData'], (result) => {
                sendResponse(result.pageData);
            });
        }
        return true;
    }
});
