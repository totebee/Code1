const extpay = ExtPay('kit');
let userPaid = false;
let captures = null;
let devicePixelRatio = 1;
let pageData = { url: '', title: '' };

// State management
let annotations = [];
let redoStack = [];
let currentTool = 'select';
let isDrawing = false;
let startPos = {x: 0, y: 0};
let tempAnnotation = null;

const resultCanvas = document.getElementById('resultCanvas');
const annotationCanvas = document.getElementById('annotationCanvas');
const rCtx = resultCanvas.getContext('2d', { willReadFrequently: true });
const aCtx = annotationCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.premium-feature').forEach(el => {
                el.classList.remove('premium-feature');
                if (el.title) el.title = el.title.replace('(PRO)', '').trim();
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

        captures = response.captures;
        devicePixelRatio = response.devicePixelRatio;
        pageData = { url: response.url, title: response.title };

        const totalWidth = response.totalWidth * devicePixelRatio;
        const totalHeight = response.totalHeight * devicePixelRatio;

        resultCanvas.width = totalWidth;
        resultCanvas.height = totalHeight;
        annotationCanvas.width = totalWidth;
        annotationCanvas.height = totalHeight;

        // Render combined images
        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    rCtx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        // Handle crop if provided from "Selected Area"
        if (response.crop) {
            applyCrop(
                response.crop.x * devicePixelRatio,
                response.crop.y * devicePixelRatio,
                response.crop.width * devicePixelRatio,
                response.crop.height * devicePixelRatio
            );
        }

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasWrapper').classList.remove('hidden');

        setupAnnotationCanvas();
    });
}

function applyCrop(x, y, w, h) {
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    tempCanvas.getContext('2d').drawImage(resultCanvas, x, y, w, h, 0, 0, w, h);

    resultCanvas.width = w;
    resultCanvas.height = h;
    rCtx.clearRect(0, 0, w, h);
    rCtx.drawImage(tempCanvas, 0, 0);

    annotationCanvas.width = w;
    annotationCanvas.height = h;
}

function setupAnnotationCanvas() {
    annotationCanvas.addEventListener('mousedown', startAnnotating);
    window.addEventListener('mousemove', drawAnnotation);
    window.addEventListener('mouseup', endAnnotating);
}

function startAnnotating(e) {
    if (currentTool === 'select') return;
    if (!userPaid) {
        showPremiumModal();
        return;
    }

    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;

    isDrawing = true;
    startPos = {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            addAnnotation({
                type: 'text',
                x: startPos.x,
                y: startPos.y,
                text: text,
                color: '#4f46e5'
            });
        }
        isDrawing = false;
    }
}

function drawAnnotation(e) {
    if (!isDrawing) return;

    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;

    const currentX = (e.clientX - rect.left) * scaleX;
    const currentY = (e.clientY - rect.top) * scaleY;

    tempAnnotation = {
        type: currentTool,
        x1: startPos.x,
        y1: startPos.y,
        x2: currentX,
        y2: currentY,
        color: '#4f46e5'
    };

    renderAll();
}

function endAnnotating() {
    if (!isDrawing) return;
    isDrawing = false;
    if (tempAnnotation) {
        if (tempAnnotation.type === 'blur') {
            applyBlur(tempAnnotation);
        } else {
            addAnnotation(tempAnnotation);
        }
        tempAnnotation = null;
    }
}

function addAnnotation(ann) {
    annotations.push(ann);
    redoStack = [];
    renderAll();
}

function renderAll() {
    aCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    annotations.forEach(drawSingle);
    if (tempAnnotation) drawSingle(tempAnnotation);
}

function drawSingle(ann) {
    aCtx.strokeStyle = ann.color || '#4f46e5';
    aCtx.fillStyle = ann.color || '#4f46e5';
    aCtx.lineWidth = 4;

    if (ann.type === 'rect') {
        aCtx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
    } else if (ann.type === 'arrow') {
        drawArrow(aCtx, ann.x1, ann.y1, ann.x2, ann.y2);
    } else if (ann.type === 'text') {
        aCtx.font = '24px Arial';
        aCtx.fillText(ann.text, ann.x, ann.y);
    } else if (ann.type === 'blur') {
        aCtx.setLineDash([5, 5]);
        aCtx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
        aCtx.setLineDash([]);
    }
}

function drawArrow(ctx, fromX, fromY, toX, toY) {
    const headlen = 15;
    const angle = Math.atan2(toY - fromY, toX - fromX);
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(toX, toY);
    ctx.lineTo(toX - headlen * Math.cos(angle - Math.PI / 6), toY - headlen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(toX - headlen * Math.cos(angle + Math.PI / 6), toY - headlen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
}

function applyBlur(ann) {
    const x = Math.min(ann.x1, ann.x2);
    const y = Math.min(ann.y1, ann.y2);
    const w = Math.abs(ann.x1 - ann.x2);
    const h = Math.abs(ann.y1 - ann.y2);

    if (w < 5 || h < 5) return;
    const originalData = rCtx.getImageData(x, y, w, h);
    rCtx.filter = 'blur(10px)';
    rCtx.drawImage(resultCanvas, x, y, w, h, x, y, w, h);
    rCtx.filter = 'none';

    annotations.push({
        type: 'blur_applied',
        x: x, y: y, w: w, h: h,
        originalData: originalData
    });
    renderAll();
}

// Export Logic
function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = resultCanvas.width;
    finalCanvas.height = resultCanvas.height;
    const fCtx = finalCanvas.getContext('2d');
    fCtx.drawImage(resultCanvas, 0, 0);
    fCtx.drawImage(annotationCanvas, 0, 0);
    return finalCanvas;
}

function getFilename(format) {
    let filename = document.getElementById('filenameInput').value || 'kit_screenshot_{date}';
    if (userPaid) {
        const now = new Date();
        const dateStr = now.toISOString().split('T')[0];
        const timeStr = now.getHours() + '-' + now.getMinutes();
        filename = filename
            .replace(/{date}/g, dateStr + '_' + timeStr)
            .replace(/{title}/g, pageData.title || 'no_title')
            .replace(/{url}/g, (pageData.url || 'no_url').replace(/[^a-z0-9]/gi, '_'));
    } else {
        filename = 'kit_screenshot_' + Date.now();
    }
    return filename + '.' + format;
}

document.getElementById('downloadBtn').addEventListener('click', async () => {
    const format = document.getElementById('exportFormat').value;

    if (format !== 'png' && !userPaid) {
        showPremiumModal();
        return;
    }

    const canvas = getStitchedCanvas();

    if (format === 'pdf') {
        downloadPdf(canvas);
    } else {
        const mimeType = format === 'jpg' ? 'image/jpeg' : `image/${format}`;
        const link = document.createElement('a');
        link.download = getFilename(format === 'jpg' ? 'jpg' : format);
        link.href = canvas.toDataURL(mimeType, 0.9);
        link.click();
    }
});

function downloadPdf(canvas) {
    const { jsPDF } = window.jspdf;
    const imgData = canvas.toDataURL('image/jpeg', 0.85);

    const pdfWidth = 210; // A4
    const pdfHeight = 297;
    const imgWidth = pdfWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    const doc = new jsPDF('p', 'mm', 'a4');
    let heightLeft = imgHeight;
    let position = 0;

    doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
    heightLeft -= pdfHeight;

    while (heightLeft >= 0) {
        position = heightLeft - imgHeight;
        doc.addPage();
        doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
        heightLeft -= pdfHeight;
    }

    doc.save(getFilename('pdf'));
}

// Tool Selection
document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (btn.id.startsWith('tool-')) {
            document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentTool = btn.id.replace('tool-', '');
        }
    });
});

// Undo / Redo
document.getElementById('undo-btn').addEventListener('click', () => {
    if (annotations.length === 0) return;
    const last = annotations.pop();
    if (last.type === 'blur_applied') {
        rCtx.putImageData(last.originalData, last.x, last.y);
    }
    redoStack.push(last);
    renderAll();
});

document.getElementById('redo-btn').addEventListener('click', () => {
    if (redoStack.length === 0) return;
    const last = redoStack.pop();
    if (last.type === 'blur_applied') {
        applyBlur({x1: last.x, y1: last.y, x2: last.x + last.w, y2: last.y + last.h});
    } else {
        annotations.push(last);
    }
    renderAll();
});

// Premium Modal
function showPremiumModal() {
    document.getElementById('premiumModal').classList.remove('hidden');
}

document.getElementById('closeModal').addEventListener('click', () => {
    document.getElementById('premiumModal').classList.add('hidden');
});

document.getElementById('modalUpgradeBtn').addEventListener('click', () => {
    extpay.openPaymentPage();
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

init();
