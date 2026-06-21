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

    if (request.action === 'capture_visible_only') {
        chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
            const tab = tabs[0];
            chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
                const pageData = {
                    captures: [{dataUrl: dataUrl, x: 0, y: 0}],
                    totalWidth: tab.width,
                    totalHeight: tab.height,
                    devicePixelRatio: request.devicePixelRatio || 1,
                    title: tab.title,
                    url: tab.url
                };
                saveAndShowResult(pageData);
            });
        });
    }

    if (request.action === 'show_result') {
        saveAndShowResult(request);
    }

    if (request.action === 'get_page_data') {
        chrome.storage.local.get('pageData', (data) => {
            sendResponse(data.pageData);
        });
        return true;
    }

    if (request.action === 'get_history') {
        chrome.storage.local.get('captureHistory', (data) => {
            sendResponse(data.captureHistory || []);
        });
        return true;
    }
});

function saveAndShowResult(data) {
    // Save to local storage for persistence and to handle large data
    chrome.storage.local.set({pageData: data}, () => {
        chrome.tabs.create({url: chrome.runtime.getURL('html/result.html')});
        updateHistory(data);
    });
}

function updateHistory(data) {
    chrome.storage.local.get('captureHistory', (result) => {
        let history = result.captureHistory || [];
        const entry = {
            title: data.title || 'Untitled',
            url: data.url || '',
            timestamp: new Date().toISOString()
        };
        history.unshift(entry);
        history = history.slice(0, 10); // Keep last 10
        chrome.storage.local.set({captureHistory: history});
    });
}
