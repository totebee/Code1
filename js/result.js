const extpay = ExtPay('kit');
let userPaid = false;
let currentCapture = null;
let annotations = [];
let redoStack = [];
let currentTool = null;
let isDrawing = false;
let startX, startY;

const resultCanvas = document.getElementById('resultCanvas');
const resultCtx = resultCanvas.getContext('2d', { willReadFrequently: true });
const annotationCanvas = document.getElementById('annotationCanvas');
const annotationCtx = annotationCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.body.classList.add('paid');
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function init() {
    await checkUser();

    const urlParams = new URLSearchParams(window.location.search);
    const captureId = urlParams.get('id');

    chrome.runtime.sendMessage({action: 'get_captures', id: captureId}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>Screenshot not found. It may have been deleted or the session expired.</p>';
            return;
        }

        currentCapture = response;
        document.getElementById('pageTitle').textContent = response.title;
        document.getElementById('pageUrl').textContent = response.url;
        document.getElementById('filenameInput').value = response.title.replace(/[^a-z0-9]/gi, '_').toLowerCase();

        await renderScreenshot(response);
        setupAnnotationCanvas();
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasArea').classList.remove('hidden');

        loadHistory();
    });
}

async function renderScreenshot(data) {
    const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = data;

    let finalWidth = totalWidth;
    let finalHeight = totalHeight;

    if (crop) {
        finalWidth = crop.width;
        finalHeight = crop.height;
    }

    resultCanvas.width = finalWidth * devicePixelRatio;
    resultCanvas.height = finalHeight * devicePixelRatio;

    for (const capture of captures) {
        await new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                let dx = capture.x;
                let dy = capture.y;

                if (crop) {
                    dx -= crop.x;
                    dy -= crop.y;
                }

                resultCtx.drawImage(img, dx * devicePixelRatio, dy * devicePixelRatio);
                resolve();
            };
            img.src = capture.dataUrl;
        });
    }
}

function setupAnnotationCanvas() {
    annotationCanvas.width = resultCanvas.width;
    annotationCanvas.height = resultCanvas.height;
    annotationCanvas.style.width = resultCanvas.offsetWidth + 'px';
    annotationCanvas.style.height = resultCanvas.offsetHeight + 'px';

    annotationCanvas.addEventListener('mousedown', startAnnotating);
    window.addEventListener('mousemove', drawAnnotation);
    window.addEventListener('mouseup', endAnnotating);
}

function startAnnotating(e) {
    if (!currentTool) return;
    isDrawing = true;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;

    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;

    redoStack = []; // Clear redo on new action
}

function drawAnnotation(e) {
    if (!isDrawing || !currentTool) return;

    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    const currentX = (e.clientX - rect.left) * scaleX;
    const currentY = (e.clientY - rect.top) * scaleY;

    annotationCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    renderAllAnnotations();

    annotationCtx.strokeStyle = '#2563eb';
    annotationCtx.lineWidth = 5;
    annotationCtx.lineCap = 'round';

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
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    const endX = (e.clientX - rect.left) * scaleX;
    const endY = (e.clientY - rect.top) * scaleY;

    if (Math.abs(endX - startX) < 5 && Math.abs(endY - startY) < 5 && currentTool !== 'text') {
        annotationCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
        renderAllAnnotations();
        return;
    }

    if (currentTool === 'rect') {
        annotations.push({
            type: 'rect',
            x: startX,
            y: startY,
            w: endX - startX,
            h: endY - startY,
            color: '#2563eb'
        });
    } else if (currentTool === 'arrow') {
        annotations.push({
            type: 'arrow',
            x1: startX,
            y1: startY,
            x2: endX,
            y2: endY,
            color: '#2563eb'
        });
    } else if (currentTool === 'blur') {
        if (!userPaid) {
            extpay.openPaymentPage();
            annotationCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
            renderAllAnnotations();
            return;
        }
        applyBlur(startX, startY, endX - startX, endY - startY);
    } else if (currentTool === 'text') {
        addTextAnnotation(startX, startY);
    }

    renderAllAnnotations();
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

function renderAllAnnotations() {
    annotationCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    annotations.forEach(ann => {
        annotationCtx.strokeStyle = ann.color || '#2563eb';
        annotationCtx.lineWidth = 5;
        annotationCtx.lineCap = 'round';

        if (ann.type === 'rect') {
            annotationCtx.strokeRect(ann.x, ann.y, ann.w, ann.h);
        } else if (ann.type === 'arrow') {
            drawArrow(annotationCtx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.type === 'text') {
            annotationCtx.fillStyle = ann.color || '#2563eb';
            annotationCtx.font = 'bold 30px Arial';
            annotationCtx.fillText(ann.text, ann.x, ann.y);
        }
    });
}

// Tool Selection
document.getElementById('downloadBtn').addEventListener('click', async () => {
    const format = document.getElementById('exportFormat').value;
    if (format !== 'png' && !userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const stitchedCanvas = document.createElement('canvas');
    stitchedCanvas.width = resultCanvas.width;
    stitchedCanvas.height = resultCanvas.height;
    const sCtx = stitchedCanvas.getContext('2d');

    // Draw original
    sCtx.drawImage(resultCanvas, 0, 0);
    // Draw annotations
    sCtx.drawImage(annotationCanvas, 0, 0);

    const filename = getFilename(format);

    if (format === 'pdf') {
        const { jsPDF } = window.jspdf;
        const imgData = stitchedCanvas.toDataURL('image/jpeg', 0.95);

        // Split long images into multiple pages
        const pageWidth = 210;
        const pageHeight = 297;
        const imgWidth = pageWidth;
        const imgHeight = (stitchedCanvas.height * imgWidth) / stitchedCanvas.width;

        const doc = new jsPDF('p', 'mm', 'a4');
        let heightLeft = imgHeight;
        let position = 0;

        doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;

        while (heightLeft >= 0) {
            position = heightLeft - imgHeight;
            doc.addPage();
            doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
            heightLeft -= pageHeight;
        }
        doc.save(filename);
    } else {
        const mimeType = format === 'jpg' ? 'image/jpeg' : `image/${format}`;
        const dataUrl = stitchedCanvas.toDataURL(mimeType, 0.9);
        const link = document.createElement('a');
        link.download = filename;
        link.href = dataUrl;
        link.click();
    }
});

function getFilename(extension) {
    let filename = document.getElementById('filenameInput').value || 'screenshot';
    if (userPaid) {
        const now = new Date();
        const date = now.toISOString().split('T')[0];
        const time = now.getHours() + '-' + now.getMinutes() + '-' + now.getSeconds();

        filename = filename
            .replace(/{title}/g, currentCapture.title)
            .replace(/{url}/g, currentCapture.url.replace(/https?:\/\//, '').split('/')[0])
            .replace(/{date}/g, date)
            .replace(/{time}/g, time);
    }

    // Sanitize
    filename = filename.replace(/[/\\?%*:|"<>]/g, '-');

    return filename + '.' + (extension === 'jpg' ? 'jpg' : extension);
}

document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const tool = btn.id.replace('tool-', '');
        if (tool === 'rect' || tool === 'arrow' || tool === 'text' || tool === 'blur') {
            if (currentTool === tool) {
                currentTool = null;
                btn.classList.remove('active');
            } else {
                document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
                currentTool = tool;
                btn.classList.add('active');
            }
        }
    });
});

document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('redoBtn').addEventListener('click', redo);

// Crop Tool Logic
let isCropping = false;
const cropBtn = document.getElementById('cropBtn');
const cropOverlay = document.getElementById('cropOverlay');
const cropArea = document.getElementById('cropArea');
const confirmCrop = document.getElementById('confirmCrop');
const cancelCropBtn = document.getElementById('cancelCrop');

cropBtn.addEventListener('click', () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    isCropping = true;
    cropOverlay.classList.remove('hidden');
});

cropOverlay.addEventListener('mousedown', (e) => {
    if (!isCropping) return;
    startX = e.clientX;
    startY = e.clientY;
    cropArea.style.left = startX + 'px';
    cropArea.style.top = startY + 'px';
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
});

cropOverlay.addEventListener('mousemove', (e) => {
    if (!isCropping || e.buttons !== 1) return;
    const currentX = e.clientX;
    const currentY = e.clientY;

    const width = Math.abs(currentX - startX);
    const height = Math.abs(currentY - startY);
    const left = Math.min(startX, currentX);
    const top = Math.min(startY, currentY);

    cropArea.style.width = width + 'px';
    cropArea.style.height = height + 'px';
    cropArea.style.left = left + 'px';
    cropArea.style.top = top + 'px';
});

confirmCrop.addEventListener('click', () => {
    const rect = cropArea.getBoundingClientRect();
    const canvasRect = resultCanvas.getBoundingClientRect();

    const scaleX = resultCanvas.width / canvasRect.width;
    const scaleY = resultCanvas.height / canvasRect.height;

    const cropX = (rect.left - canvasRect.left) * scaleX;
    const cropY = (rect.top - canvasRect.top) * scaleY;
    const cropW = rect.width * scaleX;
    const cropH = rect.height * scaleY;

    if (cropW < 10 || cropH < 10) return;

    const newCanvas = document.createElement('canvas');
    newCanvas.width = cropW;
    newCanvas.height = cropH;
    const newCtx = newCanvas.getContext('2d');

    // First draw original to new canvas
    newCtx.drawImage(resultCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    // Also need to adjust annotations or just clear them. Usually commercial tools clear or bake them.
    // We'll clear them for simplicity in this crop operation.
    annotations = [];
    redoStack = [];

    resultCanvas.width = cropW;
    resultCanvas.height = cropH;
    resultCtx.drawImage(newCanvas, 0, 0);

    setupAnnotationCanvas();
    renderAllAnnotations();

    closeCrop();
});

cancelCropBtn.addEventListener('click', closeCrop);

function closeCrop() {
    isCropping = false;
    cropOverlay.classList.add('hidden');
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
}

function undo() {
    if (annotations.length === 0) return;
    const last = annotations.pop();

    if (last.type === 'blur') {
        // Restore original pixels for blur
        resultCtx.putImageData(last.originalData, last.x, last.y);
    }

    redoStack.push(last);
    renderAllAnnotations();
}

function redo() {
    if (redoStack.length === 0) return;
    const item = redoStack.pop();

    if (item.type === 'blur') {
        // Re-apply blur
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = item.w;
        tempCanvas.height = item.h;
        const tempCtx = tempCanvas.getContext('2d');
        tempCtx.drawImage(resultCanvas, item.x, item.y, item.w, item.h, 0, 0, item.w, item.h);

        resultCtx.filter = 'blur(10px)';
        resultCtx.drawImage(tempCanvas, item.x, item.y);
        resultCtx.filter = 'none';
    }

    annotations.push(item);
    renderAllAnnotations();
}

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'z') {
        undo();
    } else if (e.ctrlKey && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {
        redo();
    }
});

function applyBlur(x, y, w, h) {
    // Normalize coordinates
    const nx = w > 0 ? x : x + w;
    const ny = h > 0 ? y : y + h;
    const nw = Math.abs(w);
    const nh = Math.abs(h);

    if (nw < 5 || nh < 5) return;

    // Get original data for undo
    const originalData = resultCtx.getImageData(nx, ny, nw, nh);

    // Create temporary canvas for blurring
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = nw;
    tempCanvas.height = nh;
    const tempCtx = tempCanvas.getContext('2d');

    tempCtx.drawImage(resultCanvas, nx, ny, nw, nh, 0, 0, nw, nh);

    // Apply blur
    resultCtx.filter = 'blur(10px)';
    resultCtx.drawImage(tempCanvas, nx, ny);
    resultCtx.filter = 'none';

    annotations.push({
        type: 'blur',
        x: nx,
        y: ny,
        w: nw,
        h: nh,
        originalData: originalData
    });
}

function addTextAnnotation(x, y) {
    const text = prompt('Enter text:');
    if (text) {
        annotations.push({
            type: 'text',
            text: text,
            x: x,
            y: y,
            color: '#2563eb'
        });
    } else {
        // Reset tool if cancelled
        currentTool = null;
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
    }
}
function loadHistory() {
    chrome.runtime.sendMessage({action: 'get_history'}, (history) => {
        const list = document.getElementById('historyList');
        if (!list) return;
        list.innerHTML = '';

        if (history && history.length > 0) {
            // Show history section
            list.parentElement.style.display = 'flex';
            list.style.display = 'flex';

            history.forEach(item => {
                const div = document.createElement('div');
                div.className = 'history-item';
                div.style.padding = '0.5rem';
                div.style.fontSize = '0.7rem';
                div.style.borderBottom = '1px solid var(--border-color)';
                div.style.cursor = 'pointer';
                div.style.overflow = 'hidden';
                div.style.textOverflow = 'ellipsis';
                div.style.whiteSpace = 'nowrap';
                div.title = item.title;
                div.textContent = item.title;

                div.onclick = () => {
                    window.location.href = `result.html?id=${item.id}`;
                };

                list.appendChild(div);
            });
        }
    });
}

init();
