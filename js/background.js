importScripts('ExtPay.js');

const extpay = ExtPay('kit');
extpay.startBackground();

let currentCaptures = null;
let history = [];

// Initialize history from storage
chrome.storage.local.get(['screenshot_history'], (result) => {
    if (result.screenshot_history) {
        history = result.screenshot_history;
    }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'capture_visible') {
        chrome.tabs.captureVisibleTab(null, {format: 'png'}, (dataUrl) => {
            if (chrome.runtime.lastError) {
                sendResponse({error: chrome.runtime.lastError.message});
            } else {
                sendResponse({dataUrl: dataUrl});
            }
        });
        return true;
    }

    if (request.action === 'show_result') {
        const id = 'cap_' + Date.now();
        currentCaptures = {
            id: id,
            captures: request.captures,
            totalWidth: request.totalWidth,
            totalHeight: request.totalHeight,
            devicePixelRatio: request.devicePixelRatio,
            url: sender.tab ? sender.tab.url : '',
            title: sender.tab ? sender.tab.title : 'Screenshot',
            timestamp: new Date().toISOString()
        };

        // Save to storage
        chrome.storage.local.set({[id]: currentCaptures}, () => {
            // Update history list
            const historyItem = {
                id: id,
                title: currentCaptures.title,
                url: currentCaptures.url,
                timestamp: currentCaptures.timestamp
            };
            history.unshift(historyItem);
            if (history.length > 20) {
                const removed = history.pop();
                chrome.storage.local.remove(removed.id);
            }
            chrome.storage.local.set({['screenshot_history']: history});

            chrome.tabs.create({url: chrome.runtime.getURL('html/result.html?id=' + id)});
        });
    }

    if (request.action === 'get_captures') {
        const id = request.id;
        if (id) {
            chrome.storage.local.get([id], (result) => {
                sendResponse(result[id]);
            });
        } else {
            sendResponse(currentCaptures);
        }
        return true;
    }

    if (request.action === 'get_history') {
        sendResponse(history);
    }

    if (request.action === 'delete_capture') {
        const id = request.id;
        history = history.filter(item => item.id !== id);
        chrome.storage.local.set({['screenshot_history']: history});
        chrome.storage.local.remove(id);
        sendResponse({status: 'deleted'});
    }
});
