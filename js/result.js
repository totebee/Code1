const extpay = ExtPay('kit');
let userPaid = false;
let pageData = null;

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

        pageData = response;
        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = response;
        const canvas = document.getElementById('resultCanvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        canvas.width = totalWidth * devicePixelRatio;
        canvas.height = totalHeight * devicePixelRatio;

        const loadPromises = captures.map(capture => {
            return new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    ctx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        });

        await Promise.all(loadPromises);

        if (crop) {
            const cropX = crop.x * devicePixelRatio;
            const cropY = crop.y * devicePixelRatio;
            const cropW = crop.width * devicePixelRatio;
            const cropH = crop.height * devicePixelRatio;

            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = cropW;
            tempCanvas.height = cropH;
            tempCanvas.getContext('2d').drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

            canvas.width = cropW;
            canvas.height = cropH;
            ctx.drawImage(tempCanvas, 0, 0);
        }

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('toolbar').classList.remove('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');

        setupAnnotationCanvas();
    });
}

const annotations = [];
const redoStack = [];
let currentTool = 'arrow';
let isDrawing = false;
let startX_draw, startY_draw;

function setupAnnotationCanvas() {
    const mainCanvas = document.getElementById('resultCanvas');
    const annCanvas = document.getElementById('annotationCanvas');
    annCanvas.width = mainCanvas.width;
    annCanvas.height = mainCanvas.height;

    const ctx = annCanvas.getContext('2d');

    annCanvas.addEventListener('mousedown', startDrawing);
    annCanvas.addEventListener('mousemove', draw);
    annCanvas.addEventListener('mouseup', endDrawing);

    document.getElementById('toolArrow').onclick = () => setTool('arrow');
    document.getElementById('toolRect').onclick = () => setTool('rect');
    document.getElementById('toolText').onclick = () => setTool('text');
    document.getElementById('toolBlur').onclick = () => {
        if (!userPaid) return extpay.openPaymentPage();
        setTool('blur');
    };

    document.getElementById('toolUndo').onclick = undo;
    document.getElementById('toolRedo').onclick = redo;
}

function undo() {
    if (annotations.length > 0) {
        const ann = annotations.pop();
        if (ann.tool === 'blur' && ann.originalData) {
            const canvas = document.getElementById('resultCanvas');
            const ctx = canvas.getContext('2d');
            ctx.putImageData(ann.originalData, ann.x, ann.y);
        }
        redoStack.push(ann);
        const annCanvas = document.getElementById('annotationCanvas');
        renderAnnotations(annCanvas.getContext('2d'));
    }
}

function redo() {
    if (redoStack.length > 0) {
        const ann = redoStack.pop();
        if (ann.tool === 'blur') {
            applyBlur(ann.x, ann.y, ann.w, ann.h);
        }
        annotations.push(ann);
        const annCanvas = document.getElementById('annotationCanvas');
        renderAnnotations(annCanvas.getContext('2d'));
    }
}

function setTool(tool) {
    currentTool = tool;
    document.querySelectorAll('.tool-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById('tool' + tool.charAt(0).toUpperCase() + tool.slice(1)).classList.add('active');
}

function startDrawing(e) {
    isDrawing = true;
    const rect = e.target.getBoundingClientRect();
    startX_draw = e.clientX - rect.left;
    startY_draw = e.clientY - rect.top;
}

function draw(e) {
    if (!isDrawing) return;
    const annCanvas = document.getElementById('annotationCanvas');
    const ctx = annCanvas.getContext('2d');
    const rect = e.target.getBoundingClientRect();
    const currentX = e.clientX - rect.left;
    const currentY = e.clientY - rect.top;

    ctx.clearRect(0, 0, annCanvas.width, annCanvas.height);
    renderAnnotations(ctx);

    const color = document.getElementById('toolColor').value;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 5;

    if (currentTool === 'arrow') {
        drawArrow(ctx, startX_draw, startY_draw, currentX, currentY);
    } else if (currentTool === 'rect') {
        ctx.strokeRect(startX_draw, startY_draw, currentX - startX_draw, currentY - startY_draw);
    } else if (currentTool === 'blur') {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.fillRect(startX_draw, startY_draw, currentX - startX_draw, currentY - startY_draw);
        ctx.setLineDash([5, 5]);
        ctx.strokeRect(startX_draw, startY_draw, currentX - startX_draw, currentY - startY_draw);
        ctx.setLineDash([]);
    }
}

function endDrawing(e) {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = e.target.getBoundingClientRect();
    const endX = e.clientX - rect.left;
    const endY = e.clientY - rect.top;
    const color = document.getElementById('toolColor').value;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotations.push({tool: 'text', x: startX_draw, y: startY_draw, text, color});
        }
    } else if (currentTool === 'blur') {
        const canvas = document.getElementById('resultCanvas');
        const ctx = canvas.getContext('2d');
        const originalData = ctx.getImageData(startX_draw, startY_draw, endX - startX_draw, endY - startY_draw);
        applyBlur(startX_draw, startY_draw, endX - startX_draw, endY - startY_draw);
        annotations.push({tool: 'blur', x: startX_draw, y: startY_draw, w: endX - startX_draw, h: endY - startY_draw, originalData});
    } else {
        annotations.push({tool: currentTool, x1: startX_draw, y1: startY_draw, x2: endX, y2: endY, color});
    }

    redoStack.length = 0;
    const annCanvas = document.getElementById('annotationCanvas');
    renderAnnotations(annCanvas.getContext('2d'));
}

function drawArrow(ctx, x1, y1, x2, y2) {
    const headlen = 15;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const angle = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - headlen * Math.cos(angle - Math.PI / 6), y2 - headlen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headlen * Math.cos(angle + Math.PI / 6), y2 - headlen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
}

function renderAnnotations(ctx) {
    const annCanvas = document.getElementById('annotationCanvas');
    ctx.clearRect(0, 0, annCanvas.width, annCanvas.height);

    annotations.forEach(ann => {
        ctx.strokeStyle = ann.color;
        ctx.fillStyle = ann.color;
        ctx.lineWidth = 5;

        if (ann.tool === 'arrow') {
            drawArrow(ctx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.tool === 'rect') {
            ctx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
        } else if (ann.tool === 'text') {
            ctx.font = '24px Arial';
            ctx.fillText(ann.text, ann.x, ann.y);
        } else if (ann.tool === 'blur') {
            // Blur is applied to resultCanvas directly for simplicity in this implementation
            // But we could keep it here if we want it undoable
        }
    });
}

function applyBlur(x, y, w, h) {
    const canvas = document.getElementById('resultCanvas');
    const ctx = canvas.getContext('2d');
    const imageData = ctx.getImageData(x, y, w, h);

    // Very simple blur (pixelation)
    const size = 10;
    for (let py = 0; py < h; py += size) {
        for (let px = 0; px < w; px += size) {
            const r = imageData.data[((py * w) + px) * 4];
            const g = imageData.data[((py * w) + px) * 4 + 1];
            const b = imageData.data[((py * w) + px) * 4 + 2];

            for (let ny = 0; ny < size && py + ny < h; ny++) {
                for (let nx = 0; nx < size && px + nx < w; nx++) {
                    const i = (((py + ny) * w) + (px + nx)) * 4;
                    imageData.data[i] = r;
                    imageData.data[i + 1] = g;
                    imageData.data[i + 2] = b;
                }
            }
        }
    }
    ctx.putImageData(imageData, x, y);
}

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let filename = input.value;

    if (userPaid && filename) {
        if (pageData) {
            const date = new Date().toISOString().split('T')[0];
            filename = filename.replace(/{title}/g, pageData.title || 'capture');
            filename = filename.replace(/{url}/g, (pageData.url || 'url').replace(/https?:\/\//, '').replace(/\//g, '_'));
            filename = filename.replace(/{date}/g, date);
        }
        return filename.endsWith('.' + extension) ? filename : filename + '.' + extension;
    }
    return `screenshot_${new Date().getTime()}.${extension}`;
}

function getStitchedCanvas() {
    const mainCanvas = document.getElementById('resultCanvas');
    const annCanvas = document.getElementById('annotationCanvas');
    const stitched = document.createElement('canvas');
    stitched.width = mainCanvas.width;
    stitched.height = mainCanvas.height;
    const ctx = stitched.getContext('2d');
    ctx.drawImage(mainCanvas, 0, 0);
    ctx.drawImage(annCanvas, 0, 0);
    return stitched;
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

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const canvas = getStitchedCanvas();

    // PDF dimensions
    const pdfWidth = 210; // A4 mm
    const pdfHeight = 297; // A4 mm
    const canvasRatio = canvas.height / canvas.width;
    const imgWidth = pdfWidth;
    const imgHeight = pdfWidth * canvasRatio;

    const doc = new jsPDF('p', 'mm', 'a4');

    if (imgHeight <= pdfHeight) {
        // Fits in one page
        const imgData = canvas.toDataURL('image/jpeg', 0.9);
        doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight);
    } else {
        // Multi-page logic: split canvas into segments
        let remainingHeight = canvas.height;
        let sourceY = 0;
        const segmentCanvas = document.createElement('canvas');
        segmentCanvas.width = canvas.width;
        const segmentHeightPx = (canvas.width * pdfHeight) / pdfWidth;

        while (remainingHeight > 0) {
            const currentSegmentHeight = Math.min(remainingHeight, segmentHeightPx);
            segmentCanvas.height = currentSegmentHeight;
            const sCtx = segmentCanvas.getContext('2d');
            sCtx.drawImage(canvas, 0, sourceY, canvas.width, currentSegmentHeight, 0, 0, canvas.width, currentSegmentHeight);

            const imgData = segmentCanvas.toDataURL('image/jpeg', 0.9);
            doc.addImage(imgData, 'JPEG', 0, 0, pdfWidth, (currentSegmentHeight * pdfWidth) / canvas.width);

            remainingHeight -= currentSegmentHeight;
            sourceY += currentSegmentHeight;
            if (remainingHeight > 0) doc.addPage();
        }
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
