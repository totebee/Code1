const extpay = ExtPay('kit');
let userPaid = false;
let pageData = {};

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.premium-btn').forEach(btn => {
                btn.textContent = btn.textContent.replace('(PRO)', '').trim();
                btn.style.borderColor = '#10b981';
                btn.style.color = '#10b981';
            });
            document.querySelectorAll('.premium-input').forEach(input => {
                input.placeholder = input.placeholder.replace('(PRO)', '').trim();
                input.style.borderColor = '#10b981';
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

        pageData = {
            url: response.url || '',
            title: response.title || '',
            date: new Date().toISOString().split('T')[0]
        };

        const {captures, totalWidth, totalHeight, devicePixelRatio} = response;
        const canvas = document.getElementById('resultCanvas');
        const ctx = canvas.getContext('2d');

        canvas.width = totalWidth * devicePixelRatio;
        canvas.height = totalHeight * devicePixelRatio;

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

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');

        if (response.crop) {
            applyCrop(response.crop);
        }

        setupAnnotationCanvas();
    });
}

function applyCrop(crop) {
    const canvas = document.getElementById('resultCanvas');
    const dpr = window.devicePixelRatio || 1;
    const cropX = crop.x * dpr;
    const cropY = crop.y * dpr;
    const cropW = crop.width * dpr;
    const cropH = crop.height * dpr;

    const newCanvas = document.createElement('canvas');
    newCanvas.width = cropW;
    newCanvas.height = cropH;
    const newCtx = newCanvas.getContext('2d');
    newCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    canvas.width = cropW;
    canvas.height = cropH;
    canvas.getContext('2d').drawImage(newCanvas, 0, 0);
}

let annotations = [];
let currentTool = null;
let isDrawing = false;
let startX, startY;
let redoStack = [];

function setupAnnotationCanvas() {
    const resultCanvas = document.getElementById('resultCanvas');
    const annotationCanvas = document.getElementById('annotationCanvas');
    annotationCanvas.width = resultCanvas.width;
    annotationCanvas.height = resultCanvas.height;
    annotationCanvas.style.width = resultCanvas.style.width;
    annotationCanvas.style.height = resultCanvas.style.height;

    annotationCanvas.addEventListener('mousedown', startAnnotating);
    annotationCanvas.addEventListener('mousemove', drawAnnotation);
    annotationCanvas.addEventListener('mouseup', stopAnnotating);
}

function startAnnotating(e) {
    if (!currentTool || !userPaid) return;
    isDrawing = true;
    const rect = e.target.getBoundingClientRect();
    const scaleX = e.target.width / rect.width;
    const scaleY = e.target.height / rect.height;
    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotations.push({
                type: 'text',
                x: startX,
                y: startY,
                text: text,
                color: '#ef4444'
            });
            renderAnnotations();
        }
        isDrawing = false;
    }
}

function drawAnnotation(e) {
    if (!isDrawing || !currentTool) return;
    const rect = e.target.getBoundingClientRect();
    const scaleX = e.target.width / rect.width;
    const scaleY = e.target.height / rect.height;
    const currentX = (e.clientX - rect.left) * scaleX;
    const currentY = (e.clientY - rect.top) * scaleY;

    renderAnnotations();
    const ctx = document.getElementById('annotationCanvas').getContext('2d');
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';

    if (currentTool === 'rect') {
        ctx.strokeRect(startX, startY, currentX - startX, currentY - startY);
    } else if (currentTool === 'arrow') {
        drawArrow(ctx, startX, startY, currentX, currentY);
    } else if (currentTool === 'blur') {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillRect(startX, startY, currentX - startX, currentY - startY);
    }
}

function stopAnnotating(e) {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = e.target.getBoundingClientRect();
    const scaleX = e.target.width / rect.width;
    const scaleY = e.target.height / rect.height;
    const endX = (e.clientX - rect.left) * scaleX;
    const endY = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'rect' || currentTool === 'arrow' || currentTool === 'blur') {
        const ann = {
            type: currentTool,
            x1: startX,
            y1: startY,
            x2: endX,
            y2: endY,
            color: '#ef4444'
        };
        if (currentTool === 'blur') {
            ann.originalData = applyBlur(startX, startY, endX - startX, endY - startY);
        }
        annotations.push(ann);
        redoStack = [];
        renderAnnotations();
    }
}

function drawArrow(ctx, fromx, fromy, tox, toy) {
    const headlen = 20;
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

function applyBlur(x, y, w, h, storeOriginal = true) {
    const canvas = document.getElementById('resultCanvas');
    const ctx = canvas.getContext('2d');
    const originalData = storeOriginal ? ctx.getImageData(x, y, w, h) : null;
    const imageData = ctx.getImageData(x, y, w, h);
    const data = imageData.data;

    // Simple pixelation blur
    const size = 10;
    for (let i = 0; i < h; i += size) {
        for (let j = 0; j < w; j += size) {
            const r = data[((i * w) + j) * 4];
            const g = data[((i * w) + j) * 4 + 1];
            const b = data[((i * w) + j) * 4 + 2];

            for (let ki = 0; ki < size && i + ki < h; ki++) {
                for (let kj = 0; kj < size && j + kj < w; kj++) {
                    const idx = (((i + ki) * w) + (j + kj)) * 4;
                    data[idx] = r;
                    data[idx+1] = g;
                    data[idx+2] = b;
                }
            }
        }
    }
    ctx.putImageData(imageData, x, y);
    return originalData;
}

function renderAnnotations() {
    const canvas = document.getElementById('annotationCanvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    annotations.forEach(ann => {
        ctx.strokeStyle = ann.color || '#ef4444';
        ctx.fillStyle = ann.color || '#ef4444';
        ctx.lineWidth = 5;
        if (ann.type === 'rect') {
            ctx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
        } else if (ann.type === 'arrow') {
            drawArrow(ctx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.type === 'text') {
            ctx.font = '30px Arial';
            ctx.fillText(ann.text, ann.x, ann.y);
        }
    });
}

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let filename = input.value || 'screenshot_{date}';

    if (userPaid) {
        filename = filename
            .replace(/{title}/g, pageData.title || 'capture')
            .replace(/{url}/g, (pageData.url || 'url').replace(/https?:\/\//, '').replace(/[\/\\?%*:|"<>]/g, '-'))
            .replace(/{date}/g, pageData.date);
    } else {
        filename = `screenshot_${new Date().getTime()}`;
    }

    return filename.endsWith('.' + extension) ? filename : filename + '.' + extension;
}

function getStitchedCanvas() {
    const resultCanvas = document.getElementById('resultCanvas');
    const annotationCanvas = document.getElementById('annotationCanvas');
    const stitchedCanvas = document.createElement('canvas');
    stitchedCanvas.width = resultCanvas.width;
    stitchedCanvas.height = resultCanvas.height;
    const ctx = stitchedCanvas.getContext('2d');
    ctx.drawImage(resultCanvas, 0, 0);
    ctx.drawImage(annotationCanvas, 0, 0);
    return stitchedCanvas;
}

function downloadImage(format) {
    const stitchedCanvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename(format);
    link.href = stitchedCanvas.toDataURL(`image/${format === 'jpg' ? 'jpeg' : format}`, format === 'png' ? 1.0 : 0.8);
    link.click();
}

document.getElementById('downloadPng').addEventListener('click', () => downloadImage('png'));

document.getElementById('downloadJpg')?.addEventListener('click', () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    downloadImage('jpg');
});

document.getElementById('downloadWebp')?.addEventListener('click', () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    downloadImage('webp');
});

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const stitchedCanvas = getStitchedCanvas();

    const imgWidth = 210; // A4 width in mm
    const pageHeight = 297; // A4 height in mm
    const maxPixelsPerPage = 1500; // Limit height per page to avoid massive images

    const dpr = window.devicePixelRatio || 1;
    const canvasWidth = stitchedCanvas.width;
    const canvasHeight = stitchedCanvas.height;

    const doc = new jsPDF('p', 'mm', 'a4');

    // We split by height
    let currentY = 0;
    let isFirstPage = true;

    while (currentY < canvasHeight) {
        if (!isFirstPage) doc.addPage();

        const pageCaptureHeight = Math.min(canvasHeight - currentY, (canvasWidth * pageHeight) / imgWidth, maxPixelsPerPage * dpr);

        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvasWidth;
        tempCanvas.height = pageCaptureHeight;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx.drawImage(stitchedCanvas, 0, currentY, canvasWidth, pageCaptureHeight, 0, 0, canvasWidth, pageCaptureHeight);

        const pageImgData = tempCanvas.toDataURL('image/jpeg', 0.8);
        const imgHeightMm = (pageCaptureHeight * imgWidth) / canvasWidth;

        doc.addImage(pageImgData, 'JPEG', 0, 0, imgWidth, imgHeightMm);

        currentY += pageCaptureHeight;
        isFirstPage = false;
    }

    doc.save(getFilename('pdf'));
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

// Basic Crop Logic
let isCropping = false;
let startX_crop, startY_crop, endX_crop, endY_crop;

document.getElementById('cropBtn').addEventListener('click', () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    isCropping = true;
    document.getElementById('cropOverlay').classList.remove('hidden');
});

document.getElementById('arrowBtn')?.addEventListener('click', () => {
    currentTool = currentTool === 'arrow' ? null : 'arrow';
    updateToolUI();
});

document.getElementById('rectBtn')?.addEventListener('click', () => {
    currentTool = currentTool === 'rect' ? null : 'rect';
    updateToolUI();
});

document.getElementById('textBtn')?.addEventListener('click', () => {
    currentTool = currentTool === 'text' ? null : 'text';
    updateToolUI();
});

document.getElementById('blurBtn')?.addEventListener('click', () => {
    currentTool = currentTool === 'blur' ? null : 'blur';
    updateToolUI();
});

document.getElementById('undoBtn')?.addEventListener('click', undo);
document.getElementById('redoBtn')?.addEventListener('click', redo);

function undo() {
    if (annotations.length === 0) return;
    const last = annotations.pop();
    if (last.type === 'blur' && last.originalData) {
        const canvas = document.getElementById('resultCanvas');
        canvas.getContext('2d').putImageData(last.originalData, last.x1, last.y1);
    }
    redoStack.push(last);
    renderAnnotations();
}

function redo() {
    if (redoStack.length === 0) return;
    const next = redoStack.pop();
    if (next.type === 'blur') {
        applyBlur(next.x1, next.y1, next.x2 - next.x1, next.y2 - next.y1, false);
    }
    annotations.push(next);
    renderAnnotations();
}

function updateToolUI() {
    document.querySelectorAll('.tool-btn').forEach(btn => btn.classList.remove('active'));
    if (currentTool) {
        document.getElementById(currentTool + 'Btn')?.classList.add('active');
    }
}

const cropOverlay = document.getElementById('cropOverlay');
const cropArea = document.getElementById('cropArea');

cropOverlay.addEventListener('mousedown', (e) => {
    if (!isCropping) return;
    startX_crop = e.clientX;
    startY_crop = e.clientY;
    cropArea.style.left = startX_crop + 'px';
    cropArea.style.top = startY_crop + 'px';
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
    cropArea.classList.remove('hidden');
});

cropOverlay.addEventListener('mousemove', (e) => {
    if (!isCropping || e.buttons !== 1) return;
    endX_crop = e.clientX;
    endY_crop = e.clientY;

    const width = Math.abs(endX_crop - startX_crop);
    const height = Math.abs(endY_crop - startY_crop);
    const left = Math.min(startX_crop, endX_crop);
    const top = Math.min(startY_crop, endY_crop);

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

    const cropX = (Math.min(startX_crop, endX_crop) - rect.left) * scaleX;
    const cropY = (Math.min(startY_crop, endY_crop) - rect.top) * scaleY;
    const cropW = Math.abs(endX_crop - startX_crop) * scaleX;
    const cropH = Math.abs(endY_crop - startY_crop) * scaleY;

    const newCanvas = document.createElement('canvas');
    newCanvas.width = cropW;
    newCanvas.height = cropH;
    const newCtx = newCanvas.getContext('2d');

    newCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    canvas.width = cropW;
    canvas.height = cropH;
    canvas.getContext('2d').drawImage(newCanvas, 0, 0);

    // Sync annotation canvas
    const annCanvas = document.getElementById('annotationCanvas');
    annCanvas.width = cropW;
    annCanvas.height = cropH;
    annCanvas.style.width = canvas.style.width;
    annCanvas.style.height = canvas.style.height;
    renderAnnotations();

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
