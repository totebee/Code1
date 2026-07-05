const extpay = ExtPay('kit');
let isPremium = false;
let captures = [];
let totalWidth = 0, totalHeight = 0, devicePixelRatio = 1;
let pageTitle = '', pageUrl = '';

// Annotation state
let annotations = [];
let redoStack = [];
let currentTool = null;
let isDrawing = false;
let startX, startY;
let currentAnnotation = null;

const canvas = document.getElementById('resultCanvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const annCanvas = document.getElementById('annotationCanvas');
const annCtx = annCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        isPremium = user.paid;
        if (isPremium) {
            document.body.classList.add('paid');
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.premium-feature').forEach(el => {
                el.classList.remove('premium-feature');
                if (el.textContent.includes('(PRO)')) {
                    el.textContent = el.textContent.replace('(PRO)', '').trim();
                }
                if (el.placeholder && el.placeholder.includes('(PRO)')) {
                    el.placeholder = el.placeholder.replace('(PRO)', '').trim();
                }
            });
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function init() {
    await checkUser();

    chrome.runtime.sendMessage({action: 'get_captures'}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>No screenshot data found. Please try again.</p>';
            return;
        }

        ({captures, totalWidth, totalHeight, devicePixelRatio, title: pageTitle, url: pageUrl} = response);

        canvas.width = totalWidth * devicePixelRatio;
        canvas.height = totalHeight * devicePixelRatio;
        annCanvas.width = canvas.width;
        annCanvas.height = canvas.height;

        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    ctx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        if (response.crop) {
            performCrop(response.crop.x, response.crop.y, response.crop.width, response.crop.height);
        }

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasWrapper').classList.remove('hidden');

        saveToHistory();
    });
}

function performCrop(x, y, w, h) {
    const cropX = x * devicePixelRatio;
    const cropY = y * devicePixelRatio;
    const cropW = w * devicePixelRatio;
    const cropH = h * devicePixelRatio;

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = cropW;
    tempCanvas.height = cropH;
    tempCanvas.getContext('2d').drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    canvas.width = cropW;
    canvas.height = cropH;
    ctx.drawImage(tempCanvas, 0, 0);

    annCanvas.width = cropW;
    annCanvas.height = cropH;
}

// History
async function saveToHistory() {
    const id = Date.now().toString();
    const dataUrl = canvas.toDataURL('image/png');

    chrome.storage.local.get({history: []}, (result) => {
        let history = result.history;
        history.unshift({id, title: pageTitle || 'Screenshot', url: pageUrl || '', date: new Date().toISOString()});
        if (history.length > 20) {
            const removed = history.pop();
            chrome.storage.local.remove('cap_' + removed.id);
        }
        chrome.storage.local.set({history: history});
        chrome.storage.local.set({['cap_' + id]: dataUrl}, () => {
            renderHistory();
        });
    });
}

function renderHistory() {
    const historyList = document.getElementById('historyList');
    chrome.storage.local.get({history: []}, (result) => {
        historyList.innerHTML = '';
        result.history.forEach(item => {
            const div = document.createElement('div');
            div.className = 'history-item';

            const info = document.createElement('div');
            info.className = 'history-info';
            const title = document.createElement('div');
            title.className = 'history-title';
            title.textContent = item.title;
            const date = document.createElement('div');
            date.className = 'history-date';
            date.textContent = new Date(item.date).toLocaleString();

            info.appendChild(title);
            info.appendChild(date);

            const actions = document.createElement('div');
            actions.className = 'history-actions';

            const viewBtn = document.createElement('button');
            viewBtn.textContent = '👁️';
            viewBtn.onclick = () => {
                chrome.storage.local.get('cap_' + item.id, (res) => {
                    if (res['cap_' + item.id]) {
                        const img = new Image();
                        img.onload = () => {
                            canvas.width = img.width;
                            canvas.height = img.height;
                            annCanvas.width = img.width;
                            annCanvas.height = img.height;
                            ctx.drawImage(img, 0, 0);
                            renderAnnotations();
                        };
                        img.src = res['cap_' + item.id];
                    }
                });
            };

            const delBtn = document.createElement('button');
            delBtn.textContent = '🗑️';
            delBtn.onclick = () => {
                chrome.runtime.sendMessage({action: 'delete_capture', id: item.id});
                div.remove();
            };

            actions.appendChild(viewBtn);
            actions.appendChild(delBtn);

            div.appendChild(info);
            div.appendChild(actions);
            historyList.appendChild(div);
        });
    });
}

document.getElementById('historyBtn').addEventListener('click', () => {
    document.getElementById('historySidebar').classList.toggle('hidden');
    renderHistory();
});

document.getElementById('closeHistory').addEventListener('click', () => {
    document.getElementById('historySidebar').classList.add('hidden');
});

// Annotation Tools
function setTool(tool) {
    currentTool = tool;
    document.querySelectorAll('.tool-btn').forEach(btn => btn.classList.remove('active'));
    if (tool) {
        const btnId = tool + 'Btn';
        const btn = document.getElementById(btnId);
        if (btn) btn.classList.add('active');
    }
}

document.getElementById('rectBtn').addEventListener('click', () => setTool('rect'));
document.getElementById('arrowBtn').addEventListener('click', () => setTool('arrow'));
document.getElementById('textBtn').addEventListener('click', () => setTool('text'));
document.getElementById('blurBtn').addEventListener('click', () => setTool('blur'));

annCanvas.addEventListener('mousedown', e => {
    if (!currentTool) return;
    isDrawing = true;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            addAnnotation({
                type: 'text',
                x: startX,
                y: startY,
                text: text,
                color: '#2563eb'
            });
        }
        isDrawing = false;
        renderAnnotations();
    }
});

annCanvas.addEventListener('mousemove', e => {
    if (!isDrawing || !currentTool || currentTool === 'text') return;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    const currX = (e.clientX - rect.left) * scaleX;
    const currY = (e.clientY - rect.top) * scaleY;

    renderAnnotations();
    drawPreview(startX, startY, currX, currY);
});

annCanvas.addEventListener('mouseup', e => {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    const endX = (e.clientX - rect.left) * scaleX;
    const endY = (e.clientY - rect.top) * scaleY;

    if (Math.abs(endX - startX) < 5 && Math.abs(endY - startY) < 5) return;

    addAnnotation({
        type: currentTool,
        x1: startX,
        y1: startY,
        x2: endX,
        y2: endY,
        color: '#2563eb'
    });
    renderAnnotations();
});

function addAnnotation(ann) {
    annotations.push(ann);
    redoStack = [];
    renderAnnotations();
}

function renderAnnotations() {
    annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
    annotations.forEach(ann => drawAnnotation(ann, annCtx));
}

function drawAnnotation(ann, context) {
    context.strokeStyle = ann.color || '#2563eb';
    context.fillStyle = ann.color || '#2563eb';
    context.lineWidth = 4;

    if (ann.type === 'rect') {
        context.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
    } else if (ann.type === 'arrow') {
        drawArrow(context, ann.x1, ann.y1, ann.x2, ann.y2);
    } else if (ann.type === 'text') {
        context.font = '24px Arial';
        context.fillText(ann.text, ann.x, ann.y);
    } else if (ann.type === 'blur') {
        applyBlur(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
    }
}

function drawPreview(x1, y1, x2, y2) {
    annCtx.strokeStyle = '#2563eb';
    annCtx.setLineDash([5, 5]);
    if (currentTool === 'rect' || currentTool === 'blur') {
        annCtx.strokeRect(x1, y1, x2 - x1, y2 - y1);
    } else if (currentTool === 'arrow') {
        drawArrow(annCtx, x1, y1, x2, y2);
    }
    annCtx.setLineDash([]);
}

function drawArrow(context, fromx, fromy, tox, toy) {
    const headlen = 15;
    const dx = tox - fromx;
    const dy = toy - fromy;
    const angle = Math.atan2(dy, dx);
    context.beginPath();
    context.moveTo(fromx, fromy);
    context.lineTo(tox, toy);
    context.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
    context.moveTo(tox, toy);
    context.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
    context.stroke();
}

function applyBlur(x, y, w, h) {
    // Correctly apply blur by manipulating pixel data
    // For large areas, this can be slow, but for annotations it's acceptable.
    // We get the area from the main canvas, blur it, and draw it to the annotation canvas.
    const imageData = ctx.getImageData(x, y, w, h);
    const pixels = imageData.data;

    // Simple box blur
    const passes = 3;
    for (let p = 0; p < passes; p++) {
        for (let i = 0; i < pixels.length; i += 4) {
            // Very basic "blur" - average with neighbors (simplified for performance)
            if (i > 4 && i < pixels.length - 4) {
                pixels[i] = (pixels[i-4] + pixels[i] + pixels[i+4]) / 3;
                pixels[i+1] = (pixels[i+1-4] + pixels[i+1] + pixels[i+1+4]) / 3;
                pixels[i+2] = (pixels[i+2-4] + pixels[i+2] + pixels[i+2+4]) / 3;
            }
        }
    }
    annCtx.putImageData(imageData, x, y);
}

// Undo/Redo
document.getElementById('undoBtn').addEventListener('click', () => {
    if (annotations.length > 0) {
        redoStack.push(annotations.pop());
        renderAnnotations();
    }
});

document.getElementById('redoBtn').addEventListener('click', () => {
    if (redoStack.length > 0) {
        annotations.push(redoStack.pop());
        renderAnnotations();
    }
});

// Shortcut keys
window.addEventListener('keydown', e => {
    if (e.ctrlKey && e.key === 'z') {
        document.getElementById('undoBtn').click();
    } else if (e.ctrlKey && e.key === 'y') {
        document.getElementById('redoBtn').click();
    }
});

function getStitchedCanvas() {
    const stitched = document.createElement('canvas');
    stitched.width = canvas.width;
    stitched.height = canvas.height;
    const sCtx = stitched.getContext('2d');
    sCtx.drawImage(canvas, 0, 0);
    sCtx.drawImage(annCanvas, 0, 0);
    return stitched;
}

document.getElementById('downloadPng').addEventListener('click', (e) => {
    e.preventDefault();
    const stitched = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = stitched.toDataURL('image/png');
    link.click();
});

document.getElementById('downloadJpg').addEventListener('click', (e) => {
    e.preventDefault();
    if (!isPremium) { extpay.openPaymentPage(); return; }
    const stitched = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('jpg');
    link.href = stitched.toDataURL('image/jpeg', 0.9);
    link.click();
});

document.getElementById('downloadWebp').addEventListener('click', (e) => {
    e.preventDefault();
    if (!isPremium) { extpay.openPaymentPage(); return; }
    const stitched = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('webp');
    link.href = stitched.toDataURL('image/webp', 0.9);
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async (e) => {
    e.preventDefault();
    if (!isPremium) { extpay.openPaymentPage(); return; }

    const { jsPDF } = window.jspdf;
    const stitched = getStitchedCanvas();

    const imgWidth = 210;
    const pageHeight = 297;
    const imgHeight = (stitched.height * imgWidth) / stitched.width;

    const doc = new jsPDF('p', 'mm', 'a4');

    if (imgHeight <= pageHeight) {
        doc.addImage(stitched.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, imgWidth, imgHeight);
    } else {
        let heightLeft = imgHeight;
        let page = 1;

        while (heightLeft > 0) {
            const sliceCanvas = document.createElement('canvas');
            sliceCanvas.width = stitched.width;
            const sliceHeightPx = (pageHeight * stitched.width) / imgWidth;
            sliceCanvas.height = Math.min(sliceHeightPx, (heightLeft * stitched.width) / imgWidth);

            const sliceCtx = sliceCanvas.getContext('2d');
            sliceCtx.drawImage(stitched, 0, (page - 1) * sliceHeightPx, stitched.width, sliceCanvas.height, 0, 0, stitched.width, sliceCanvas.height);

            if (page > 1) doc.addPage();
            doc.addImage(sliceCanvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, imgWidth, (sliceCanvas.height * imgWidth) / stitched.width);

            heightLeft -= pageHeight;
            page++;
        }
    }

    doc.save(getFilename('pdf'));
});

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    if (isPremium && input.value) {
        let name = input.value;
        const date = new Date();
        name = name.replace(/{title}/g, pageTitle || 'screenshot')
                    .replace(/{url}/g, pageUrl || 'unknown')
                    .replace(/{date}/g, date.toLocaleDateString().replace(/\//g, '-'))
                    .replace(/{time}/g, date.toLocaleTimeString().replace(/:/g, '-'));

        return name.endsWith('.' + extension) ? name : name + '.' + extension;
    }
    return `screenshot_${new Date().getTime()}.${extension}`;
}

init();
