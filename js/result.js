const extpay = ExtPay('kit');
let userPaid = false;
let currentCaptureId = null;
let currentMetadata = null;

const canvas = document.getElementById('resultCanvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const annotCanvas = document.getElementById('annotationCanvas');
const annotCtx = annotCanvas.getContext('2d');

let annotations = [];
let redoStack = [];
let currentTool = 'cursor';
let isDrawing = false;
let startX, startY;
let currentDPR = 1;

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

    const urlParams = new URLSearchParams(window.location.search);
    currentCaptureId = urlParams.get('id');

    loadCapture(currentCaptureId);
    loadHistory();
}

function loadCapture(id) {
    document.getElementById('loading').classList.remove('hidden');
    document.getElementById('canvasContainer').classList.add('hidden');

    chrome.runtime.sendMessage({action: 'get_captures', id: id}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>Screenshot not found.</p>';
            return;
        }

        currentMetadata = response;
        const {captures, totalWidth, totalHeight, devicePixelRatio} = response;
        currentDPR = devicePixelRatio;

        canvas.width = totalWidth * devicePixelRatio;
        canvas.height = totalHeight * devicePixelRatio;

        annotCanvas.width = canvas.width;
        annotCanvas.height = canvas.height;
        annotCanvas.style.width = totalWidth + 'px';
        annotCanvas.style.height = totalHeight + 'px';

        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    if (capture.crop) {
                        ctx.drawImage(img,
                            capture.crop.x * devicePixelRatio, capture.crop.y * devicePixelRatio,
                            capture.crop.w * devicePixelRatio, capture.crop.h * devicePixelRatio,
                            0, 0,
                            capture.crop.w * devicePixelRatio, capture.crop.h * devicePixelRatio
                        );
                    } else {
                        ctx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    }
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');

        // Reset annotations for new image
        annotations = [];
        redoStack = [];
        renderAnnotations();
    });
}

function loadHistory() {
    chrome.runtime.sendMessage({action: 'get_history'}, (history) => {
        const list = document.getElementById('historyList');
        list.innerHTML = '';
        history.forEach(item => {
            const li = document.createElement('li');
            li.className = 'history-item' + (item.id === currentCaptureId ? ' active' : '');

            const title = document.createElement('div');
            title.style.fontWeight = '600';
            title.style.fontSize = '0.85rem';
            title.style.whiteSpace = 'nowrap';
            title.style.overflow = 'hidden';
            title.style.textOverflow = 'ellipsis';
            title.textContent = item.title;

            const meta = document.createElement('div');
            meta.style.fontSize = '0.7rem';
            meta.style.color = 'var(--text-muted)';
            meta.textContent = new Date(item.timestamp).toLocaleString();

            const deleteBtn = document.createElement('button');
            deleteBtn.innerHTML = '🗑️';
            deleteBtn.style.cssText = 'float:right; border:none; background:none; cursor:pointer; font-size:0.8rem;';
            deleteBtn.onclick = (e) => {
                e.stopPropagation();
                chrome.runtime.sendMessage({action: 'delete_capture', id: item.id}, () => loadHistory());
            };

            li.appendChild(deleteBtn);
            li.appendChild(title);
            li.appendChild(meta);

            li.onclick = () => {
                window.history.pushState({}, '', '?id=' + item.id);
                currentCaptureId = item.id;
                loadCapture(item.id);
                loadHistory();
            };
            list.appendChild(li);
        });
    });
}

// Annotation Logic
const tools = ['toolCursor', 'toolRect', 'toolArrow', 'toolText', 'toolBlur'];
tools.forEach(id => {
    document.getElementById(id).addEventListener('click', () => {
        if (!userPaid && id !== 'toolCursor') {
            extpay.openPaymentPage();
            return;
        }
        tools.forEach(t => document.getElementById(t).classList.remove('active'));
        document.getElementById(id).classList.add('active');
        currentTool = id.replace('tool', '').toLowerCase();

        if (currentTool === 'cursor') {
            annotCanvas.classList.remove('active');
        } else {
            annotCanvas.classList.add('active');
        }
    });
});

annotCanvas.addEventListener('mousedown', (e) => {
    if (currentTool === 'cursor') return;
    isDrawing = true;
    const rect = annotCanvas.getBoundingClientRect();
    startX = (e.clientX - rect.left) * (annotCanvas.width / rect.width);
    startY = (e.clientY - rect.top) * (annotCanvas.height / rect.height);
});

annotCanvas.addEventListener('mousemove', (e) => {
    if (!isDrawing) return;
    const rect = annotCanvas.getBoundingClientRect();
    const currentX = (e.clientX - rect.left) * (annotCanvas.width / rect.width);
    const currentY = (e.clientY - rect.top) * (annotCanvas.height / rect.height);

    renderAnnotations();
    drawPreview(startX, startY, currentX, currentY);
});

annotCanvas.addEventListener('mouseup', (e) => {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = annotCanvas.getBoundingClientRect();
    const endX = (e.clientX - rect.left) * (annotCanvas.width / rect.width);
    const endY = (e.clientY - rect.top) * (annotCanvas.height / rect.height);

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            addAnnotation({tool: 'text', x: startX, y: startY, text: text});
        }
    } else if (Math.abs(startX - endX) > 2 || Math.abs(startY - endY) > 2) {
        if (currentTool === 'blur') {
            // Special handling for blur: apply to base canvas but keep as undoable action
            const imageData = ctx.getImageData(
                Math.min(startX, endX), Math.min(startY, endY),
                Math.abs(endX - startX), Math.abs(endY - startY)
            );
            addAnnotation({
                tool: 'blur',
                x1: startX, y1: startY, x2: endX, y2: endY,
                originalData: imageData
            });
            applyBlur(Math.min(startX, endX), Math.min(startY, endY), Math.abs(endX - startX), Math.abs(endY - startY));
        } else {
            addAnnotation({tool: currentTool, x1: startX, y1: startY, x2: endX, y2: endY});
        }
    }
    renderAnnotations();
});

function addAnnotation(ann) {
    annotations.push(ann);
    redoStack = [];
}

function renderAnnotations() {
    annotCtx.clearRect(0, 0, annotCanvas.width, annotCanvas.height);
    annotCtx.strokeStyle = '#2563eb';
    annotCtx.lineWidth = 4 * currentDPR;
    annotCtx.lineCap = 'round';
    annotCtx.font = `${20 * currentDPR}px Inter, sans-serif`;
    annotCtx.fillStyle = '#2563eb';

    annotations.forEach(ann => {
        drawAnnotation(ann, annotCtx);
    });
}

function drawAnnotation(ann, context) {
    if (ann.tool === 'rect') {
        context.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
    } else if (ann.tool === 'arrow') {
        drawArrow(context, ann.x1, ann.y1, ann.x2, ann.y2);
    } else if (ann.tool === 'text') {
        context.fillText(ann.text, ann.x, ann.y);
    }
    // Blur is on the base canvas, so we don't draw it on annotation layer
}

function drawPreview(x1, y1, x2, y2) {
    annotCtx.strokeStyle = '#2563eb';
    annotCtx.setLineDash([10, 5]);
    if (currentTool === 'rect' || currentTool === 'blur') {
        annotCtx.strokeRect(x1, y1, x2 - x1, y2 - y1);
    } else if (currentTool === 'arrow') {
        drawArrow(annotCtx, x1, y1, x2, y2);
    }
    annotCtx.setLineDash([]);
}

function drawArrow(context, fromx, fromy, tox, toy) {
    const headlen = 15 * currentDPR;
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
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tCtx = tempCanvas.getContext('2d');
    tCtx.drawImage(canvas, x, y, w, h, 0, 0, w, h);

    ctx.save();
    ctx.filter = 'blur(10px)';
    ctx.drawImage(tempCanvas, x, y);
    ctx.restore();
}

document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('redoBtn').addEventListener('click', redo);

function undo() {
    if (annotations.length === 0) return;
    const ann = annotations.pop();
    redoStack.push(ann);

    if (ann.tool === 'blur') {
        // Restore original image data for blur
        ctx.putImageData(ann.originalData, Math.min(ann.x1, ann.x2), Math.min(ann.y1, ann.y2));
    }
    renderAnnotations();
}

function redo() {
    if (redoStack.length === 0) return;
    const ann = redoStack.pop();
    annotations.push(ann);

    if (ann.tool === 'blur') {
        applyBlur(Math.min(ann.x1, ann.x2), Math.min(ann.y1, ann.y2), Math.abs(ann.x2 - ann.x1), Math.abs(ann.y2 - ann.y1));
    }
    renderAnnotations();
}

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'z') undo();
    if (e.ctrlKey && e.key === 'y') redo();
    if (e.key === 'Escape') document.getElementById('toolCursor').click();
    if (e.key === 'r') document.getElementById('toolRect').click();
    if (e.key === 'a') document.getElementById('toolArrow').click();
    if (e.key === 't') document.getElementById('toolText').click();
    if (e.key === 'b') document.getElementById('toolBlur').click();
});

// Export and Filename
function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let name = input.value || 'screenshot';

    // Support dynamic tags
    const now = new Date();
    name = name.replace('{date}', now.toLocaleDateString().replace(/\//g, '-'))
               .replace('{time}', now.toLocaleTimeString().replace(/:/g, '-'))
               .replace('{title}', currentMetadata ? currentMetadata.title : document.title)
               .replace(/[<>:"/\\|?*]/g, '_'); // Sanitize

    return `${name}.${extension}`;
}

document.getElementById('downloadBtn').addEventListener('click', async () => {
    const format = document.getElementById('exportFormat').value;

    if (!userPaid && format !== 'png') {
        extpay.openPaymentPage();
        return;
    }

    // Stitch annotations to base canvas for download
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const eCtx = exportCanvas.getContext('2d');
    eCtx.drawImage(canvas, 0, 0);

    // Draw annotations on top
    eCtx.strokeStyle = '#2563eb';
    eCtx.lineWidth = 4 * currentDPR;
    eCtx.lineCap = 'round';
    eCtx.font = `${20 * currentDPR}px Inter, sans-serif`;
    eCtx.fillStyle = '#2563eb';
    annotations.forEach(ann => drawAnnotation(ann, eCtx));

    if (format === 'pdf') {
        const { jsPDF } = window.jspdf;
        const imgData = exportCanvas.toDataURL('image/jpeg', 0.95);
        const pdf = new jsPDF('p', 'mm', 'a4');
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = pdf.internal.pageSize.getHeight();
        const imgWidth = pdfWidth;
        const imgHeight = (exportCanvas.height * imgWidth) / exportCanvas.width;

        let heightLeft = imgHeight;
        let position = 0;

        pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
        heightLeft -= pdfHeight;

        while (heightLeft >= 0) {
            position = heightLeft - imgHeight;
            pdf.addPage();
            pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
            heightLeft -= pdfHeight;
        }
        pdf.save(getFilename('pdf'));
    } else {
        const mime = format === 'webp' ? 'image/webp' : (format === 'jpg' ? 'image/jpeg' : 'image/png');
        const link = document.createElement('a');
        link.download = getFilename(format);
        link.href = exportCanvas.toDataURL(mime, 0.9);
        link.click();
    }
});

// Crop Logic
let isCropping = false;
let cropStartX, cropStartY, cropEndX, cropEndY;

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
    cropStartX = e.clientX;
    cropStartY = e.clientY;
    cropArea.style.left = cropStartX + 'px';
    cropArea.style.top = cropStartY + 'px';
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
    cropArea.classList.remove('hidden');
});

cropOverlay.addEventListener('mousemove', (e) => {
    if (!isCropping || e.buttons !== 1) return;
    cropEndX = e.clientX;
    cropEndY = e.clientY;

    const width = Math.abs(cropEndX - cropStartX);
    const height = Math.abs(cropEndY - cropStartY);
    const left = Math.min(cropStartX, cropEndX);
    const top = Math.min(cropStartY, cropEndY);

    cropArea.style.width = width + 'px';
    cropArea.style.height = height + 'px';
    cropArea.style.left = left + 'px';
    cropArea.style.top = top + 'px';
});

document.getElementById('confirmCrop').addEventListener('click', () => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const x = (Math.min(cropStartX, cropEndX) - rect.left) * scaleX;
    const y = (Math.min(cropStartY, cropEndY) - rect.top) * scaleY;
    const w = Math.abs(cropEndX - cropStartX) * scaleX;
    const h = Math.abs(cropEndY - cropStartY) * scaleY;

    if (w < 10 || h < 10) return;

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tCtx = tempCanvas.getContext('2d');
    tCtx.drawImage(canvas, x, y, w, h, 0, 0, w, h);

    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(tempCanvas, 0, 0);

    annotCanvas.width = w;
    annotCanvas.height = h;
    annotCanvas.style.width = (w / currentDPR) + 'px';
    annotCanvas.style.height = (h / currentDPR) + 'px';

    // Clear annotations as they refer to old coordinates
    annotations = [];
    redoStack = [];
    renderAnnotations();

    cancelCrop();
});

document.getElementById('cancelCrop').addEventListener('click', cancelCrop);

function cancelCrop() {
    isCropping = false;
    document.getElementById('cropOverlay').classList.add('hidden');
}

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

init();
