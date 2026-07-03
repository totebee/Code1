const extpay = ExtPay('kit');
let userPaid = false;
let currentCapture = null;
let annotations = [];
let redoStack = [];
let currentTool = 'select';
let isDrawing = false;
let startX, startY;

// Canvas elements
const resultCanvas = document.getElementById('resultCanvas');
const annotationCanvas = document.getElementById('annotationCanvas');
const resultCtx = resultCanvas.getContext('2d', { willReadFrequently: true });
const annotationCtx = annotationCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.body.classList.add('paid');
            document.getElementById('goPremium').classList.add('hidden');
        }
    } catch (e) {
        console.error('ExtPay error:', e);
    }
}

function sanitizeFilename(name) {
    return name.replace(/[<>:"/\\|?*]/g, '_');
}

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let template = input.value || 'screenshot_{date}_{time}';

    if (!userPaid) {
        template = 'screenshot_' + Date.now();
    }

    const now = new Date();
    const date = now.toISOString().split('T')[0];
    const time = now.getHours().toString().padStart(2, '0') +
                 now.getMinutes().toString().padStart(2, '0') +
                 now.getSeconds().toString().padStart(2, '0');

    let filename = template
        .replace('{title}', currentCapture?.title || 'Untitled')
        .replace('{url}', currentCapture?.url || 'unknown')
        .replace('{date}', date)
        .replace('{time}', time);

    return sanitizeFilename(filename) + '.' + extension;
}

async function loadHistory() {
    chrome.storage.local.get(['history'], (result) => {
        const history = result.history || [];
        const container = document.getElementById('historyList');
        container.innerHTML = '';

        history.forEach(item => {
            const el = document.createElement('div');
            el.className = 'history-item';
            el.innerHTML = `
                <span class="history-item-title">${item.title}</span>
                <span class="history-item-date">${new Date(item.timestamp).toLocaleString()}</span>
                <button class="history-item-delete" data-id="${item.id}">🗑️</button>
            `;
            el.addEventListener('click', (e) => {
                if (e.target.classList.contains('history-item-delete')) return;
                window.location.href = `result.html?id=${item.id}`;
            });

            el.querySelector('.history-item-delete').addEventListener('click', (e) => {
                e.stopPropagation();
                chrome.runtime.sendMessage({action: 'delete_capture', id: item.id}, () => {
                    loadHistory();
                });
            });

            container.appendChild(el);
        });
    });
}

async function init() {
    await checkUser();
    loadHistory();

    const urlParams = new URLSearchParams(window.location.search);
    const captureId = urlParams.get('id');

    chrome.runtime.sendMessage({action: 'get_captures', id: captureId}, async (response) => {
        if (!response) {
            document.getElementById('loadingOverlay').innerHTML = '<p>Screenshot not found.</p>';
            return;
        }

        currentCapture = response;
        document.getElementById('pageTitle').textContent = response.title || 'Untitled';
        document.getElementById('pageUrl').textContent = response.url || '';

        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = response;

        // Initial setup for sizing
        if (captures.length === 1) {
             const img = new Image();
             img.onload = () => {
                let w = img.width;
                let h = img.height;

                if (crop) {
                    resultCanvas.width = crop.width * devicePixelRatio;
                    resultCanvas.height = crop.height * devicePixelRatio;
                    resultCtx.drawImage(img, crop.x * devicePixelRatio, crop.y * devicePixelRatio, crop.width * devicePixelRatio, crop.height * devicePixelRatio, 0, 0, resultCanvas.width, resultCanvas.height);
                } else {
                    resultCanvas.width = w;
                    resultCanvas.height = h;
                    resultCtx.drawImage(img, 0, 0);
                }
                finalizeInit();
             };
             img.src = captures[0].dataUrl;
        } else {
            resultCanvas.width = totalWidth * devicePixelRatio;
            resultCanvas.height = totalHeight * devicePixelRatio;

            for (const capture of captures) {
                await new Promise((resolve) => {
                    const img = new Image();
                    img.onload = () => {
                        resultCtx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                        resolve();
                    };
                    img.src = capture.dataUrl;
                });
            }
            finalizeInit();
        }
    });
}

function finalizeInit() {
    annotationCanvas.width = resultCanvas.width;
    annotationCanvas.height = resultCanvas.height;
    annotationCanvas.style.width = (resultCanvas.width / window.devicePixelRatio) + 'px';
    annotationCanvas.style.height = (resultCanvas.height / window.devicePixelRatio) + 'px';
    resultCanvas.style.width = (resultCanvas.width / window.devicePixelRatio) + 'px';
    resultCanvas.style.height = (resultCanvas.height / window.devicePixelRatio) + 'px';

    document.getElementById('loadingOverlay').classList.add('hidden');
    setupAnnotationEvents();
}

// DROPDOWN
document.getElementById('exportDropdownBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('exportMenu').classList.toggle('hidden');
});

window.addEventListener('click', () => {
    document.getElementById('exportMenu').classList.add('hidden');
});

// EXPORTS
function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = resultCanvas.width;
    finalCanvas.height = resultCanvas.height;
    const ctx = finalCanvas.getContext('2d');
    ctx.drawImage(resultCanvas, 0, 0);
    ctx.drawImage(annotationCanvas, 0, 0);
    return finalCanvas;
}

document.getElementById('downloadPng').addEventListener('click', () => {
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = canvas.toDataURL('image/png');
    link.click();
});

document.getElementById('downloadJpg').addEventListener('click', () => {
    if (!userPaid) return extpay.openPaymentPage();
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('jpg');
    link.href = canvas.toDataURL('image/jpeg', 0.9);
    link.click();
});

document.getElementById('downloadWebp').addEventListener('click', () => {
    if (!userPaid) return extpay.openPaymentPage();
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('webp');
    link.href = canvas.toDataURL('image/webp', 0.9);
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) return extpay.openPaymentPage();
    const { jsPDF } = window.jspdf;
    const canvas = getStitchedCanvas();

    const imgWidth = 210; // A4 mm
    const pageHeight = 297;
    const canvasHeightInMm = (canvas.height * imgWidth) / canvas.width;

    const doc = new jsPDF('p', 'mm', 'a4');

    // We segment the canvas if it's too long
    const segmentHeightPx = 1500;
    const totalHeight = canvas.height;
    let currentY = 0;
    let firstPage = true;

    while (currentY < totalHeight) {
        if (!firstPage) doc.addPage();

        const h = Math.min(segmentHeightPx, totalHeight - currentY);
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = h;
        tempCanvas.getContext('2d').drawImage(canvas, 0, currentY, canvas.width, h, 0, 0, canvas.width, h);

        const imgData = tempCanvas.toDataURL('image/jpeg', 0.8);
        const mmHeight = (h * imgWidth) / canvas.width;

        doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, mmHeight);

        currentY += h;
        firstPage = false;
    }

    doc.save(getFilename('pdf'));
});

// ANNOTATION TOOLS
function setupAnnotationEvents() {
    document.querySelectorAll('.tool-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (btn.id === 'cropBtn') return; // Handled separately
            if (btn.classList.contains('pro-feature') && !userPaid) {
                extpay.openPaymentPage();
                return;
            }
            document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentTool = btn.dataset.tool;
        });
    });

    annotationCanvas.addEventListener('mousedown', startAnnotating);
    window.addEventListener('mousemove', drawAnnotation);
    window.addEventListener('mouseup', endAnnotating);
}

function startAnnotating(e) {
    if (currentTool === 'select') return;
    isDrawing = true;
    const rect = annotationCanvas.getBoundingClientRect();
    const scale = resultCanvas.width / rect.width;
    startX = (e.clientX - rect.left) * scale;
    startY = (e.clientY - rect.top) * scale;
}

function drawAnnotation(e) {
    if (!isDrawing) return;
    const rect = annotationCanvas.getBoundingClientRect();
    const scale = resultCanvas.width / rect.width;
    const currentX = (e.clientX - rect.left) * scale;
    const currentY = (e.clientY - rect.top) * scale;

    annotationCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    renderAnnotations();

    annotationCtx.strokeStyle = '#2563eb';
    annotationCtx.lineWidth = 5;
    annotationCtx.fillStyle = 'rgba(37, 99, 235, 0.2)';

    if (currentTool === 'rect') {
        annotationCtx.strokeRect(startX, startY, currentX - startX, currentY - startY);
    } else if (currentTool === 'arrow') {
        drawArrow(annotationCtx, startX, startY, currentX, currentY);
    } else if (currentTool === 'blur') {
        annotationCtx.setLineDash([5, 5]);
        annotationCtx.strokeRect(startX, startY, currentX - startX, currentY - startY);
        annotationCtx.setLineDash([]);
    }
}

function endAnnotating(e) {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = annotationCanvas.getBoundingClientRect();
    const scale = resultCanvas.width / rect.width;
    const endX = (e.clientX - rect.left) * scale;
    const endY = (e.clientY - rect.top) * scale;

    const annotation = {
        tool: currentTool,
        x1: startX,
        y1: startY,
        x2: endX,
        y2: endY
    };

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotation.text = text;
            annotations.push(annotation);
        }
    } else if (currentTool === 'blur') {
        // Apply blur directly to resultCanvas for performance/simplicity or keep as object
        // Better keep as object and render with filter
        annotations.push(annotation);
    } else if (Math.abs(endX - startX) > 5 || Math.abs(endY - startY) > 5) {
        annotations.push(annotation);
    }

    redoStack = [];
    updateUndoRedoButtons();
    renderAnnotations();
}

function drawArrow(ctx, x1, y1, x2, y2) {
    const headlen = 20;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headlen * Math.cos(angle - Math.PI / 6), y2 - headlen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headlen * Math.cos(angle + Math.PI / 6), y2 - headlen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
}

function renderAnnotations() {
    annotationCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    annotations.forEach(ann => {
        annotationCtx.strokeStyle = '#2563eb';
        annotationCtx.fillStyle = '#2563eb';
        annotationCtx.lineWidth = 5;

        if (ann.tool === 'rect') {
            annotationCtx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
        } else if (ann.tool === 'arrow') {
            drawArrow(annotationCtx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.tool === 'text') {
            annotationCtx.font = 'bold 40px Arial';
            annotationCtx.fillText(ann.text, ann.x1, ann.y1);
        } else if (ann.tool === 'blur') {
            const x = Math.min(ann.x1, ann.x2);
            const y = Math.min(ann.y1, ann.y2);
            const w = Math.abs(ann.x2 - ann.x1);
            const h = Math.abs(ann.y2 - ann.y1);

            annotationCtx.save();
            annotationCtx.filter = 'blur(10px)';
            annotationCtx.drawImage(resultCanvas, x, y, w, h, x, y, w, h);
            annotationCtx.restore();
        }
    });
}

// UNDO/REDO
document.getElementById('undoBtn').addEventListener('click', () => {
    if (annotations.length > 0) {
        redoStack.push(annotations.pop());
        renderAnnotations();
        updateUndoRedoButtons();
    }
});

document.getElementById('redoBtn').addEventListener('click', () => {
    if (redoStack.length > 0) {
        annotations.push(redoStack.pop());
        renderAnnotations();
        updateUndoRedoButtons();
    }
});

function updateUndoRedoButtons() {
    document.getElementById('undoBtn').disabled = annotations.length === 0;
    document.getElementById('redoBtn').disabled = redoStack.length === 0;
}

// CROP
let cropStartX, cropStartY, cropEndX, cropEndY;
document.getElementById('cropBtn').addEventListener('click', () => {
    if (!userPaid) return extpay.openPaymentPage();
    document.getElementById('cropOverlay').classList.remove('hidden');
    // Default crop box
    const w = annotationCanvas.width / 2;
    const h = annotationCanvas.height / 2;
    const l = annotationCanvas.width / 4;
    const t = annotationCanvas.height / 4;
    updateCropBox(l, t, w, h);
});

function updateCropBox(l, t, w, h) {
    const box = document.getElementById('cropSelection');
    const scale = annotationCanvas.offsetWidth / annotationCanvas.width;
    box.style.left = (l * scale) + 'px';
    box.style.top = (t * scale) + 'px';
    box.style.width = (w * scale) + 'px';
    box.style.height = (h * scale) + 'px';
    cropStartX = l; cropStartY = t; cropEndX = l + w; cropEndY = t + h;
}

document.getElementById('confirmCrop').addEventListener('click', () => {
    const w = Math.abs(cropEndX - cropStartX);
    const h = Math.abs(cropEndY - cropStartY);

    const tempResult = document.createElement('canvas');
    tempResult.width = w; tempResult.height = h;
    tempResult.getContext('2d').drawImage(resultCanvas, cropStartX, cropStartY, w, h, 0, 0, w, h);

    const tempAnn = document.createElement('canvas');
    tempAnn.width = w; tempAnn.height = h;
    tempAnn.getContext('2d').drawImage(annotationCanvas, cropStartX, cropStartY, w, h, 0, 0, w, h);

    resultCanvas.width = w; resultCanvas.height = h;
    resultCtx.drawImage(tempResult, 0, 0);

    annotationCanvas.width = w; annotationCanvas.height = h;
    annotationCtx.drawImage(tempAnn, 0, 0);

    finalizeInit(); // Recalculate styles
    document.getElementById('cropOverlay').classList.add('hidden');
});

document.getElementById('cancelCrop').addEventListener('click', () => {
    document.getElementById('cropOverlay').classList.add('hidden');
});

init();
