const extpay = ExtPay('kit');
let userPaid = false;
let pageData = null;
let annotations = [];
let redoStack = [];
let currentTool = null;
let isDrawing = false;
let startX, startY;
let tempAnnotation = null;

const canvas = document.getElementById('resultCanvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const annotationCanvas = document.getElementById('annotationCanvas');
const actx = annotationCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.body.classList.add('paid');
            document.getElementById('goPremium').classList.add('hidden');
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

        // Load all images first to get dimensions if needed, or just use passed dimensions
        const loadedImages = await Promise.all(captures.map(cap => {
            return new Promise((resolve) => {
                const img = new Image();
                img.onload = () => resolve({img, x: cap.x, y: cap.y});
                img.src = cap.dataUrl;
            });
        }));

        if (crop) {
            canvas.width = crop.width * devicePixelRatio;
            canvas.height = crop.height * devicePixelRatio;

            // For a single capture with crop
            const cap = loadedImages[0];
            ctx.drawImage(cap.img,
                crop.x * devicePixelRatio, crop.y * devicePixelRatio,
                crop.width * devicePixelRatio, crop.height * devicePixelRatio,
                0, 0,
                crop.width * devicePixelRatio, crop.height * devicePixelRatio
            );
        } else {
            canvas.width = totalWidth * devicePixelRatio;
            canvas.height = totalHeight * devicePixelRatio;

            for (const item of loadedImages) {
                ctx.drawImage(item.img, item.x * devicePixelRatio, item.y * devicePixelRatio);
            }
        }

        setupAnnotationCanvas();
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('editorContainer').classList.remove('hidden');
    });
}

function setupAnnotationCanvas() {
    annotationCanvas.width = canvas.width;
    annotationCanvas.height = canvas.height;
    annotationCanvas.style.width = canvas.clientWidth + 'px';
    annotationCanvas.style.height = canvas.clientHeight + 'px';
}

window.addEventListener('resize', () => {
    annotationCanvas.style.width = canvas.clientWidth + 'px';
    annotationCanvas.style.height = canvas.clientHeight + 'px';
});

// Annotation Logic
const tools = {
    arrow: 'arrow',
    rect: 'rect',
    text: 'text',
    blur: 'blur'
};

document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (btn.classList.contains('premium-tool') && !userPaid) {
            extpay.openPaymentPage();
            return;
        }

        if (btn.id === 'undoBtn') { undo(); return; }
        if (btn.id === 'redoBtn') { redo(); return; }
        if (btn.id === 'cropBtn') { startCrop(); return; }

        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = tools[btn.id.replace('tool', '').toLowerCase()];
    });
});

annotationCanvas.addEventListener('mousedown', e => {
    if (!currentTool) return;
    isDrawing = true;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            addAnnotation({
                type: 'text',
                x: startX,
                y: startY,
                text,
                color: document.getElementById('toolColor').value,
                size: parseInt(document.getElementById('toolSize').value) * 5
            });
        }
        isDrawing = false;
    }
});

annotationCanvas.addEventListener('mousemove', e => {
    if (!isDrawing || !currentTool || currentTool === 'text') return;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    const currentX = (e.clientX - rect.left) * scaleX;
    const currentY = (e.clientY - rect.top) * scaleY;

    tempAnnotation = {
        type: currentTool,
        startX, startY,
        endX: currentX,
        endY: currentY,
        color: document.getElementById('toolColor').value,
        size: parseInt(document.getElementById('toolSize').value)
    };

    drawAnnotations();
});

annotationCanvas.addEventListener('mouseup', () => {
    if (isDrawing && tempAnnotation) {
        addAnnotation(tempAnnotation);
    }
    isDrawing = false;
    tempAnnotation = null;
});

function addAnnotation(ann) {
    if (ann.type === 'blur') {
        // Normalize coordinates for blur tool to avoid negative dimensions
        const x = Math.min(ann.startX, ann.endX);
        const y = Math.min(ann.startY, ann.endY);
        const w = Math.abs(ann.endX - ann.startX);
        const h = Math.abs(ann.endY - ann.startY);

        // Ensure we have some area to blur
        if (w === 0 || h === 0) return;

        ann.startX = x;
        ann.startY = y;
        ann.endX = x + w;
        ann.endY = y + h;

        // Blurring is destructive on the main canvas for simplicity in this version,
        // but we'll store it as an annotation so it can be "undone" by storing the original pixels.
        ann.originalData = ctx.getImageData(x, y, w, h);

        ctx.filter = 'blur(10px)';
        ctx.drawImage(canvas, x, y, w, h, x, y, w, h);
        ctx.filter = 'none';
    }

    annotations.push(ann);
    redoStack = [];
    drawAnnotations();
}

function undo() {
    if (annotations.length === 0) return;
    const last = annotations.pop();
    if (last.type === 'blur') {
        ctx.putImageData(last.originalData, last.startX, last.startY);
    }
    redoStack.push(last);
    drawAnnotations();
}

function redo() {
    if (redoStack.length === 0) return;
    const next = redoStack.pop();
    if (next.type === 'blur') {
        const x = next.startX;
        const y = next.startY;
        const w = next.endX - next.startX;
        const h = next.endY - next.startY;
        next.originalData = ctx.getImageData(x, y, w, h);
        ctx.filter = 'blur(10px)';
        ctx.drawImage(canvas, x, y, w, h, x, y, w, h);
        ctx.filter = 'none';
    }
    annotations.push(next);
    drawAnnotations();
}

function drawAnnotations() {
    actx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);

    const drawItem = (ann) => {
        actx.strokeStyle = ann.color;
        actx.fillStyle = ann.color;
        actx.lineWidth = ann.size;
        actx.font = `${ann.size}px Inter, sans-serif`;

        if (ann.type === 'rect') {
            actx.strokeRect(ann.startX, ann.startY, ann.endX - ann.startX, ann.endY - ann.startY);
        } else if (ann.type === 'arrow') {
            drawArrow(actx, ann.startX, ann.startY, ann.endX, ann.endY, ann.size * 3);
        } else if (ann.type === 'text') {
            actx.fillText(ann.text, ann.x, ann.y);
        }
    };

    annotations.forEach(ann => {
        if (ann.type !== 'blur') drawItem(ann);
    });

    if (tempAnnotation && tempAnnotation.type !== 'blur') {
        drawItem(tempAnnotation);
    }
}

function drawArrow(context, fromx, fromy, tox, toy, headlen) {
    const dx = tox - fromx;
    const dy = toy - fromy;
    const angle = Math.atan2(dy, dx);
    context.beginPath();
    context.moveTo(fromx, fromy);
    context.lineTo(tox, toy);
    context.stroke();
    context.beginPath();
    context.moveTo(tox, toy);
    context.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
    context.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
    context.closePath();
    context.fill();
}

// Export Logic
function getFilename(ext) {
    let filename = document.getElementById('filenameInput').value || 'screenshot_{date}';
    const dateStr = new Date().toISOString().split('T')[0];
    const timeStr = new Date().toLocaleTimeString().replace(/:/g, '-');

    filename = filename
        .replace(/{title}/g, pageData.title || 'capture')
        .replace(/{url}/g, (pageData.url || 'local').replace(/https?:\/\//, '').split('/')[0])
        .replace(/{date}/g, `${dateStr}_${timeStr}`);

    return filename.endsWith('.' + ext) ? filename : filename + '.' + ext;
}

function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = canvas.width;
    finalCanvas.height = canvas.height;
    const fctx = finalCanvas.getContext('2d');
    fctx.drawImage(canvas, 0, 0);
    fctx.drawImage(annotationCanvas, 0, 0);
    return finalCanvas;
}

document.getElementById('downloadPng').addEventListener('click', () => {
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = getStitchedCanvas().toDataURL('image/png');
    link.click();
});

document.getElementById('downloadJpg').addEventListener('click', () => {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    const link = document.createElement('a');
    link.download = getFilename('jpg');
    link.href = getStitchedCanvas().toDataURL('image/jpeg', 0.9);
    link.click();
});

document.getElementById('downloadWebp').addEventListener('click', () => {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    const link = document.createElement('a');
    link.download = getFilename('webp');
    link.href = getStitchedCanvas().toDataURL('image/webp', 0.9);
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    const { jsPDF } = window.jspdf;
    const finalCanvas = getStitchedCanvas();

    // Multi-page logic
    const imgData = finalCanvas.toDataURL('image/jpeg', 0.9);
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = pageWidth;
    const imgHeight = (finalCanvas.height * imgWidth) / finalCanvas.width;

    let heightLeft = imgHeight;
    let position = 0;

    pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;

    while (heightLeft >= 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
    }

    pdf.save(getFilename('pdf'));
});

// Crop Logic
let cropping = false;
function startCrop() {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    cropping = true;
    document.getElementById('cropOverlay').classList.remove('hidden');
}

const cropOverlay = document.getElementById('cropOverlay');
const cropArea = document.getElementById('cropArea');
let cStartX, cStartY, cEndX, cEndY;

cropOverlay.addEventListener('mousedown', e => {
    cStartX = e.clientX;
    cStartY = e.clientY;
    cropArea.style.left = cStartX + 'px';
    cropArea.style.top = cStartY + 'px';
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
});

cropOverlay.addEventListener('mousemove', e => {
    if (e.buttons !== 1) return;
    cEndX = e.clientX;
    cEndY = e.clientY;
    const left = Math.min(cStartX, cEndX);
    const top = Math.min(cStartY, cEndY);
    const width = Math.abs(cEndX - cStartX);
    const height = Math.abs(cEndY - cStartY);
    cropArea.style.left = left + 'px';
    cropArea.style.top = top + 'px';
    cropArea.style.width = width + 'px';
    cropArea.style.height = height + 'px';
});

document.getElementById('confirmCrop').addEventListener('click', () => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const x = (Math.min(cStartX, cEndX) - rect.left) * scaleX;
    const y = (Math.min(cStartY, cEndY) - rect.top) * scaleY;
    const w = Math.abs(cEndX - cStartX) * scaleX;
    const h = Math.abs(cEndY - cStartY) * scaleY;

    // Apply crop to both canvases
    const tempC = document.createElement('canvas');
    tempC.width = w; tempC.height = h;
    tempC.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, w, h);

    const tempA = document.createElement('canvas');
    tempA.width = w; tempA.height = h;
    tempA.getContext('2d').drawImage(annotationCanvas, x, y, w, h, 0, 0, w, h);

    canvas.width = w; canvas.height = h;
    ctx.drawImage(tempC, 0, 0);

    annotationCanvas.width = w; annotationCanvas.height = h;
    actx.drawImage(tempA, 0, 0);

    setupAnnotationCanvas();
    cancelCrop();
});

document.getElementById('cancelCrop').addEventListener('click', cancelCrop);
function cancelCrop() {
    cropping = false;
    document.getElementById('cropOverlay').classList.add('hidden');
}

init();
