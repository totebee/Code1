const extpay = ExtPay('kit');
let userPaid = false;
let pageData = null;
let annotations = [];
let redoStack = [];
let currentTool = null;
let isDrawing = false;
let startX, startY;

const resultCanvas = document.getElementById('resultCanvas');
const annotationCanvas = document.getElementById('annotationCanvas');
const rctx = resultCanvas.getContext('2d', { willReadFrequently: true });
const actx = annotationCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.premium-btn, .premium-feature').forEach(el => {
                el.classList.add('paid');
                if (el.title) el.title = el.title.replace('(PRO)', '').trim();
                if (el.placeholder) el.placeholder = el.placeholder.replace('(PRO)', '').trim();
                if (el.textContent.includes('(PRO)')) el.textContent = el.textContent.replace('(PRO)', '').trim();
            });
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function init() {
    await checkUser();

    chrome.runtime.sendMessage({action: 'get_page_data'}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>No screenshot data found. Please try again.</p>';
            return;
        }

        pageData = response;
        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = response;

        resultCanvas.width = totalWidth * devicePixelRatio;
        resultCanvas.height = totalHeight * devicePixelRatio;

        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    rctx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        if (crop) {
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = crop.width * devicePixelRatio;
            tempCanvas.height = crop.height * devicePixelRatio;
            const tctx = tempCanvas.getContext('2d');
            tctx.drawImage(resultCanvas, crop.x * devicePixelRatio, crop.y * devicePixelRatio, crop.width * devicePixelRatio, crop.height * devicePixelRatio, 0, 0, crop.width * devicePixelRatio, crop.height * devicePixelRatio);

            resultCanvas.width = tempCanvas.width;
            resultCanvas.height = tempCanvas.height;
            rctx.drawImage(tempCanvas, 0, 0);
        }

        annotationCanvas.width = resultCanvas.width;
        annotationCanvas.height = resultCanvas.height;

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');

        setupAnnotationCanvas();
    });
}

function setupAnnotationCanvas() {
    annotationCanvas.addEventListener('mousedown', startAnnotation);
    annotationCanvas.addEventListener('mousemove', drawAnnotation);
    annotationCanvas.addEventListener('mouseup', endAnnotation);
}

function startAnnotation(e) {
    if (!currentTool || !userPaid) return;
    isDrawing = true;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;
}

function drawAnnotation(e) {
    if (!isDrawing) return;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    const curX = (e.clientX - rect.left) * scaleX;
    const curY = (e.clientY - rect.top) * scaleY;

    actx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    renderAnnotations();

    actx.strokeStyle = '#ff0000';
    actx.lineWidth = 5;
    actx.fillStyle = '#ff0000';

    if (currentTool === 'rectangle') {
        actx.strokeRect(startX, startY, curX - startX, curY - startY);
    } else if (currentTool === 'arrow') {
        drawArrow(actx, startX, startY, curX, curY);
    } else if (currentTool === 'blur') {
        actx.setLineDash([5, 5]);
        actx.strokeRect(startX, startY, curX - startX, curY - startY);
        actx.setLineDash([]);
    }
}

function endAnnotation(e) {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    const endX = (e.clientX - rect.left) * scaleX;
    const endY = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotations.push({tool: 'text', x: startX, y: startY, text: text});
        }
    } else if (currentTool === 'blur') {
        const x = Math.min(startX, endX);
        const y = Math.min(startY, endY);
        const w = Math.abs(endX - startX);
        const h = Math.abs(endY - startY);
        if (w > 0 && h > 0) {
            const originalData = rctx.getImageData(x, y, w, h);
            applyBlur(x, y, w, h);
            annotations.push({tool: 'blur', x, y, w, h, originalData});
        }
    } else {
        annotations.push({tool: currentTool, x1: startX, y1: startY, x2: endX, y2: endY});
    }

    actx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    renderAnnotations();
}

function renderAnnotations() {
    annotations.forEach(ann => {
        actx.strokeStyle = '#ff0000';
        actx.fillStyle = '#ff0000';
        actx.lineWidth = 5;
        if (ann.tool === 'rectangle') {
            actx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
        } else if (ann.tool === 'arrow') {
            drawArrow(actx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.tool === 'text') {
            actx.font = '30px Arial';
            actx.fillText(ann.text, ann.x, ann.y);
        }
    });
}

function drawArrow(ctx, fromx, fromy, tox, toy) {
    const headlen = 20;
    const angle = Math.atan2(toy - fromy, tox - fromx);
    ctx.beginPath();
    ctx.moveTo(fromx, fromy);
    ctx.lineTo(tox, toy);
    ctx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(tox, toy);
    ctx.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
}

function applyBlur(x, y, w, h) {
    const imageData = rctx.getImageData(x, y, w, h);
    const pixels = imageData.data;
    const level = 20;
    for (let i = 0; i < pixels.length; i += 4 * level) {
        for (let j = 0; j < level; j++) {
            const r = pixels[i];
            const g = pixels[i+1];
            const b = pixels[i+2];
            for (let k = 0; k < level; k++) {
                const idx = i + (k * 4);
                if (idx < pixels.length) {
                    pixels[idx] = r;
                    pixels[idx+1] = g;
                    pixels[idx+2] = b;
                }
            }
        }
    }
    rctx.putImageData(imageData, x, y);
}

document.getElementById('undoBtn').addEventListener('click', () => {
    if (!userPaid || annotations.length === 0) return;
    const last = annotations.pop();
    if (last.tool === 'blur') {
        rctx.putImageData(last.originalData, last.x, last.y);
    }
    actx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    renderAnnotations();
});

['Rectangle', 'Arrow', 'Text', 'Blur'].forEach(tool => {
    document.getElementById('tool' + tool).addEventListener('click', (e) => {
        if (!userPaid) {
            extpay.openPaymentPage();
            return;
        }
        document.querySelectorAll('.tool-btn').forEach(btn => btn.classList.remove('active'));
        e.target.classList.add('active');
        currentTool = tool.toLowerCase();
    });
});

function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = resultCanvas.width;
    finalCanvas.height = resultCanvas.height;
    const fctx = finalCanvas.getContext('2d');
    fctx.drawImage(resultCanvas, 0, 0);
    fctx.drawImage(annotationCanvas, 0, 0);
    return finalCanvas;
}

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let name = input.value || 'screenshot_{title}_{date}';
    if (userPaid) {
        const date = new Date().toISOString().split('T')[0];
        name = name.replace(/{title}/g, pageData.pageTitle || 'page')
                   .replace(/{url}/g, pageData.pageUrl ? new URL(pageData.pageUrl).hostname : 'url')
                   .replace(/{date}/g, date);
    } else {
        name = `screenshot_${new Date().getTime()}`;
    }
    return name.endsWith('.' + extension) ? name : name + '.' + extension;
}

document.getElementById('downloadPng').addEventListener('click', () => {
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = canvas.toDataURL('image/png');
    link.click();
});

document.getElementById('downloadJpg').addEventListener('click', () => {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('jpg');
    link.href = canvas.toDataURL('image/jpeg', 0.9);
    link.click();
});

document.getElementById('downloadWebp').addEventListener('click', () => {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('webp');
    link.href = canvas.toDataURL('image/webp', 0.9);
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    const { jsPDF } = window.jspdf;
    const canvas = getStitchedCanvas();
    const imgData = canvas.toDataURL('image/jpeg', 0.8);

    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = canvas.width;
    const imgHeight = canvas.height;
    const ratio = Math.min(pdfWidth / imgWidth, pdfHeight / imgHeight);
    const finalWidth = imgWidth * ratio;
    const finalHeight = imgHeight * ratio;

    // Handle multi-page if very tall
    let heightLeft = imgHeight;
    let position = 0;
    const pagePxHeight = (pdfHeight / ratio);

    while (heightLeft > 0) {
        const sourceHeight = Math.min(heightLeft, pagePxHeight);
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = imgWidth;
        tempCanvas.height = sourceHeight;
        const tctx = tempCanvas.getContext('2d');
        tctx.drawImage(canvas, 0, position, imgWidth, sourceHeight, 0, 0, imgWidth, sourceHeight);

        const pageDataUrl = tempCanvas.toDataURL('image/jpeg', 0.8);
        const displayHeight = sourceHeight * ratio;

        pdf.addImage(pageDataUrl, 'JPEG', 0, 0, finalWidth, displayHeight);

        heightLeft -= sourceHeight;
        position += sourceHeight;
        if (heightLeft > 0) pdf.addPage();
    }

    pdf.save(getFilename('pdf'));
});

// Reuse crop logic from old result.js but adapted
let isCropping = false;
let cropStartX, cropStartY;
const cropOverlay = document.getElementById('cropOverlay');
const cropArea = document.getElementById('cropArea');

document.getElementById('cropBtn').addEventListener('click', () => {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    isCropping = true;
    cropOverlay.classList.remove('hidden');
});

cropOverlay.addEventListener('mousedown', (e) => {
    if (!isCropping) return;
    cropStartX = e.clientX;
    cropStartY = e.clientY;
    cropArea.style.left = cropStartX + 'px';
    cropArea.style.top = cropStartY + 'px';
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
});

cropOverlay.addEventListener('mousemove', (e) => {
    if (!isCropping || e.buttons !== 1) return;
    const width = Math.abs(e.clientX - cropStartX);
    const height = Math.abs(e.clientY - cropStartY);
    cropArea.style.width = width + 'px';
    cropArea.style.height = height + 'px';
    cropArea.style.left = Math.min(e.clientX, cropStartX) + 'px';
    cropArea.style.top = Math.min(e.clientY, cropStartY) + 'px';
});

document.getElementById('confirmCrop').addEventListener('click', () => {
    const rect = resultCanvas.getBoundingClientRect();
    const scaleX = resultCanvas.width / rect.width;
    const scaleY = resultCanvas.height / rect.height;

    const areaRect = cropArea.getBoundingClientRect();
    const cx = (areaRect.left - rect.left) * scaleX;
    const cy = (areaRect.top - rect.top) * scaleY;
    const cw = areaRect.width * scaleX;
    const ch = areaRect.height * scaleY;

    if (cw > 0 && ch > 0) {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = cw;
        tempCanvas.height = ch;
        const tctx = tempCanvas.getContext('2d');
        tctx.drawImage(resultCanvas, cx, cy, cw, ch, 0, 0, cw, ch);

        resultCanvas.width = cw;
        resultCanvas.height = ch;
        rctx.drawImage(tempCanvas, 0, 0);

        annotationCanvas.width = cw;
        annotationCanvas.height = ch;
        annotations = []; // Clear annotations as they won't align
    }
    cancelCrop();
});

document.getElementById('cancelCrop').addEventListener('click', cancelCrop);
function cancelCrop() {
    isCropping = false;
    cropOverlay.classList.add('hidden');
}

init();
