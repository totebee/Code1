const extpay = ExtPay('kit');
let userPaid = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.body.classList.add('paid');
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.premium-btn').forEach(btn => {
                btn.textContent = btn.textContent.replace('(PRO)', '').trim();
            });
            document.querySelectorAll('.premium-input').forEach(input => {
                input.placeholder = input.placeholder.replace('(PRO)', '').trim();
            });
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

let annotations = [];
let redoStack = [];
let currentTool = null;
let isDrawing = false;
let startX_anno, startY_anno;
let activeTabTitle = '';
let activeTabUrl = '';

async function init() {
    await checkUser();

    chrome.runtime.sendMessage({action: 'get_captures'}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>No screenshot data found. Please try again.</p>';
            return;
        }

        const {captures, totalWidth, totalHeight, devicePixelRatio, tabTitle, tabUrl, crop} = response;
        activeTabTitle = tabTitle || 'Screenshot';
        activeTabUrl = tabUrl || '';

        const canvas = document.getElementById('resultCanvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        // Load all images first to get dimensions if necessary
        const loadedImages = await Promise.all(captures.map(c => {
            return new Promise((resolve) => {
                const img = new Image();
                img.onload = () => resolve({img, x: c.x, y: c.y});
                img.src = c.dataUrl;
            });
        }));

        let finalWidth = totalWidth * devicePixelRatio;
        let finalHeight = totalHeight * devicePixelRatio;

        if (finalWidth === 0 || finalHeight === 0) {
            finalWidth = loadedImages[0].img.width;
            finalHeight = loadedImages[0].img.height;
        }

        canvas.width = finalWidth;
        canvas.height = finalHeight;

        loadedImages.forEach(item => {
            ctx.drawImage(item.img, item.x * devicePixelRatio, item.y * devicePixelRatio);
        });

        if (crop) {
            const cropW = crop.width * devicePixelRatio;
            const cropH = crop.height * devicePixelRatio;
            const cropX = crop.x * devicePixelRatio;
            const cropY = crop.y * devicePixelRatio;

            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = cropW;
            tempCanvas.height = cropH;
            tempCanvas.getContext('2d').drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

            canvas.width = cropW;
            canvas.height = cropH;
            ctx.drawImage(tempCanvas, 0, 0);
        }

        setupAnnotationCanvas();
        saveToHistory(activeTabTitle, activeTabUrl);
        loadHistory();

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');
    });
}

async function saveToHistory(title, url) {
    if (!userPaid) return;
    const history = (await chrome.storage.local.get('captureHistory')).captureHistory || [];
    const entry = {
        title,
        url,
        timestamp: new Date().getTime()
    };
    history.unshift(entry);
    const trimmed = history.slice(0, 10);
    await chrome.storage.local.set({captureHistory: trimmed});
}

async function loadHistory() {
    if (!userPaid) return;
    const history = (await chrome.storage.local.get('captureHistory')).captureHistory || [];
    const list = document.getElementById('historyList');
    list.innerHTML = '';
    history.forEach(item => {
        const li = document.createElement('li');
        const date = new Date(item.timestamp).toLocaleDateString();

        const itemDiv = document.createElement('div');
        itemDiv.className = 'history-item';

        const titleDiv = document.createElement('div');
        titleDiv.className = 'history-title';
        titleDiv.title = item.title;
        titleDiv.textContent = item.title;

        const metaDiv = document.createElement('div');
        metaDiv.className = 'history-meta';
        metaDiv.textContent = date + ' - ';

        const link = document.createElement('a');
        link.href = item.url;
        link.target = '_blank';
        link.textContent = 'Link';

        metaDiv.appendChild(link);
        itemDiv.appendChild(titleDiv);
        itemDiv.appendChild(metaDiv);
        li.appendChild(itemDiv);
        list.appendChild(li);
    });
}

function setupAnnotationCanvas() {
    const canvas = document.getElementById('resultCanvas');
    const annoCanvas = document.getElementById('annotationCanvas');
    annoCanvas.width = canvas.width;
    annoCanvas.height = canvas.height;

    annoCanvas.addEventListener('mousedown', startAnnotation);
    annoCanvas.addEventListener('mousemove', drawAnnotation);
    annoCanvas.addEventListener('mouseup', endAnnotation);
}

function startAnnotation(e) {
    if (!currentTool || !userPaid) return;
    isDrawing = true;
    const rect = e.target.getBoundingClientRect();
    const scaleX = e.target.width / rect.width;
    const scaleY = e.target.height / rect.height;
    startX_anno = (e.clientX - rect.left) * scaleX;
    startY_anno = (e.clientY - rect.top) * scaleY;
}

function drawAnnotation(e) {
    if (!isDrawing) return;
    const annoCanvas = document.getElementById('annotationCanvas');
    const ctx = annoCanvas.getContext('2d');
    const rect = e.target.getBoundingClientRect();
    const scaleX = e.target.width / rect.width;
    const scaleY = e.target.height / rect.height;
    const currX = (e.clientX - rect.left) * scaleX;
    const currY = (e.clientY - rect.top) * scaleY;

    ctx.clearRect(0, 0, annoCanvas.width, annoCanvas.height);
    renderAnnotations();

    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 4;
    ctx.fillStyle = '#2563eb';

    if (currentTool === 'rect') {
        ctx.strokeRect(startX_anno, startY_anno, currX - startX_anno, currY - startY_anno);
    } else if (currentTool === 'arrow') {
        drawArrow(ctx, startX_anno, startY_anno, currX, currY);
    } else if (currentTool === 'blur') {
        ctx.setLineDash([5, 5]);
        ctx.strokeRect(startX_anno, startY_anno, currX - startX_anno, currY - startY_anno);
        ctx.setLineDash([]);
    }
}

async function endAnnotation(e) {
    if (!isDrawing) return;
    isDrawing = false;
    const annoCanvas = document.getElementById('annotationCanvas');
    const rect = e.target.getBoundingClientRect();
    const scaleX = e.target.width / rect.width;
    const scaleY = e.target.height / rect.height;
    const endX_anno = (e.clientX - rect.left) * scaleX;
    const endY_anno = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotations.push({type: 'text', x: startX_anno, y: startY_anno, text: text, color: '#2563eb'});
        }
    } else if (currentTool === 'rect') {
        annotations.push({type: 'rect', x: startX_anno, y: startY_anno, w: endX_anno - startX_anno, h: endY_anno - startY_anno});
    } else if (currentTool === 'arrow') {
        annotations.push({type: 'arrow', x1: startX_anno, y1: startY_anno, x2: endX_anno, y2: endY_anno});
    } else if (currentTool === 'blur') {
        const x = Math.min(startX_anno, endX_anno);
        const y = Math.min(startY_anno, endY_anno);
        const w = Math.abs(endX_anno - startX_anno);
        const h = Math.abs(endY_anno - startY_anno);
        if (w > 0 && h > 0) {
            const baseCanvas = document.getElementById('resultCanvas');
            const baseCtx = baseCanvas.getContext('2d');
            const originalData = baseCtx.getImageData(x, y, w, h);
            annotations.push({type: 'blur', x, y, w, h, originalData});
            applyBlur(x, y, w, h);
        }
    }

    renderAnnotations();
    redoStack = [];
}

function renderAnnotations() {
    const annoCanvas = document.getElementById('annotationCanvas');
    const ctx = annoCanvas.getContext('2d');
    ctx.clearRect(0, 0, annoCanvas.width, annoCanvas.height);

    annotations.forEach(anno => {
        ctx.strokeStyle = '#2563eb';
        ctx.fillStyle = '#2563eb';
        ctx.lineWidth = 4;

        if (anno.type === 'text') {
            ctx.font = '24px Arial';
            ctx.fillText(anno.text, anno.x, anno.y);
        } else if (anno.type === 'rect') {
            ctx.strokeRect(anno.x, anno.y, anno.w, anno.h);
        } else if (anno.type === 'arrow') {
            drawArrow(ctx, anno.x1, anno.y1, anno.x2, anno.y2);
        }
    });
}

function drawArrow(ctx, fromx, fromy, tox, toy) {
    const headlen = 15;
    const dx = tox - fromx;
    const dy = toy - fromy;
    const angle = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.moveTo(fromx, fromy);
    ctx.lineTo(tox, toy);
    ctx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(tox, toy);
    ctx.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
}

function applyBlur(x, y, w, h) {
    const canvas = document.getElementById('resultCanvas');
    const ctx = canvas.getContext('2d');
    ctx.filter = 'blur(10px)';
    ctx.drawImage(canvas, x, y, w, h, x, y, w, h);
    ctx.filter = 'none';
}

function undo() {
    if (annotations.length === 0) return;
    const last = annotations.pop();
    redoStack.push(last);

    if (last.type === 'blur') {
        const canvas = document.getElementById('resultCanvas');
        const ctx = canvas.getContext('2d');
        ctx.putImageData(last.originalData, last.x, last.y);
    }
    renderAnnotations();
}

document.getElementById('undoBtn').addEventListener('click', undo);

['toolText', 'toolRect', 'toolArrow', 'toolBlur'].forEach(id => {
    document.getElementById(id).addEventListener('click', (e) => {
        if (!userPaid) {
            extpay.openPaymentPage();
            return;
        }
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        currentTool = id.replace('tool', '').toLowerCase();
    });
});

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let filename = input.value;

    if (userPaid && filename) {
        const now = new Date();
        const tags = {
            '{title}': activeTabTitle,
            '{url}': activeTabUrl,
            '{date}': now.toLocaleDateString().replace(/\//g, '-'),
            '{time}': now.toLocaleTimeString().replace(/:/g, '-')
        };

        for (const [tag, value] of Object.entries(tags)) {
            filename = filename.replace(new RegExp(tag, 'g'), value);
        }
    } else {
        filename = `screenshot_${new Date().getTime()}`;
    }

    // Sanitize filename
    filename = filename.replace(/[<>:"/\\|?*]/g, '_');

    return filename.endsWith('.' + extension) ? filename : filename + '.' + extension;
}

function getStitchedCanvas() {
    const baseCanvas = document.getElementById('resultCanvas');
    const annoCanvas = document.getElementById('annotationCanvas');
    const stitchedCanvas = document.createElement('canvas');
    stitchedCanvas.width = baseCanvas.width;
    stitchedCanvas.height = baseCanvas.height;
    const ctx = stitchedCanvas.getContext('2d');
    ctx.drawImage(baseCanvas, 0, 0);
    ctx.drawImage(annoCanvas, 0, 0);
    return stitchedCanvas;
}

document.getElementById('downloadPng').addEventListener('click', () => {
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = canvas.toDataURL('image/png');
    link.click();
});

document.getElementById('downloadJpg').addEventListener('click', () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('jpg');
    link.href = canvas.toDataURL('image/jpeg', 0.9);
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const canvas = getStitchedCanvas();

    const imgWidth = 210; // A4 width in mm
    const pageHeight = 297; // A4 height in mm

    const doc = new jsPDF('p', 'mm', 'a4');

    // Split canvas into multiple pages if too long
    const segmentHeight = (canvas.width * pageHeight) / imgWidth;
    let yOffset = 0;

    while (yOffset < canvas.height) {
        if (yOffset > 0) doc.addPage();

        const tempCanvas = document.createElement('canvas');
        const h = Math.min(segmentHeight, canvas.height - yOffset);
        tempCanvas.width = canvas.width;
        tempCanvas.height = h;

        tempCanvas.getContext('2d').drawImage(canvas, 0, yOffset, canvas.width, h, 0, 0, canvas.width, h);

        const imgData = tempCanvas.toDataURL('image/jpeg', 0.9);
        const displayHeight = (h * imgWidth) / canvas.width;

        doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, displayHeight);
        yOffset += segmentHeight;
    }

    doc.save(getFilename('pdf'));
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

// Basic Crop Logic
let isCropping = false;
let startX, startY, endX, endY;

document.getElementById('cropBtn').addEventListener('click', () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    isCropping = true;
    document.getElementById('cropOverlay').classList.remove('hidden');
});

const cropOverlay = document.getElementById('cropOverlay');
const cropArea = document.getElementById('cropArea');

cropOverlay.addEventListener('mousedown', (e) => {
    if (!isCropping) return;
    startX = e.clientX;
    startY = e.clientY;
    cropArea.style.left = startX + 'px';
    cropArea.style.top = startY + 'px';
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
    cropArea.classList.remove('hidden');
});

cropOverlay.addEventListener('mousemove', (e) => {
    if (!isCropping || e.buttons !== 1) return;
    endX = e.clientX;
    endY = e.clientY;

    const width = Math.abs(endX - startX);
    const height = Math.abs(endY - startY);
    const left = Math.min(startX, endX);
    const top = Math.min(startY, endY);

    cropArea.style.width = width + 'px';
    cropArea.style.height = height + 'px';
    cropArea.style.left = left + 'px';
    cropArea.style.top = top + 'px';
});

document.getElementById('confirmCrop').addEventListener('click', () => {
    const canvas = document.getElementById('resultCanvas');
    const rect = canvas.getBoundingClientRect();

    // Translate screen coordinates to canvas coordinates
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const cropX = (Math.min(startX, endX) - rect.left) * scaleX;
    const cropY = (Math.min(startY, endY) - rect.top) * scaleY;
    const cropW = Math.abs(endX - startX) * scaleX;
    const cropH = Math.abs(endY - startY) * scaleY;

    const newCanvas = document.createElement('canvas');
    newCanvas.width = cropW;
    newCanvas.height = cropH;
    const newCtx = newCanvas.getContext('2d');

    newCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    canvas.width = cropW;
    canvas.height = cropH;
    canvas.getContext('2d').drawImage(newCanvas, 0, 0);

    cancelCrop();
});

document.getElementById('cancelCrop').addEventListener('click', cancelCrop);

function cancelCrop() {
    isCropping = false;
    document.getElementById('cropOverlay').classList.add('hidden');
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
}

init();
