const extpay = ExtPay('kit');
let userPaid = false;
let pageData = null;

let resultCanvas, resultCtx;
let annotationCanvas, annotationCtx;
let currentTool = 'select';
let isDrawing = false;
let startX, startY;
let annotations = [];
let redoStack = [];
let currentColor = '#ff0000';

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('annotationToolbar').classList.remove('hidden');
            document.querySelectorAll('.premium-item').forEach(el => {
                el.textContent = el.textContent.replace('(PRO)', '').trim();
                el.classList.remove('premium-item');
                el.classList.add('paid');
            });
            const filenameInput = document.getElementById('filenameInput');
            filenameInput.placeholder = 'Custom filename...';
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function init() {
    await checkUser();

    chrome.runtime.sendMessage({action: 'get_captures'}, async (response) => {
        if (!response) {
            // Try storage as fallback
            const data = await chrome.storage.local.get('pageData');
            if (data.pageData) {
                pageData = data.pageData;
            } else {
                document.getElementById('loading').innerHTML = '<p>No screenshot data found. Please try again.</p>';
                return;
            }
        } else {
            pageData = response;
        }

        renderScreenshots();
    });
}

async function renderScreenshots() {
    const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = pageData;

    resultCanvas = document.getElementById('resultCanvas');
    resultCtx = resultCanvas.getContext('2d', {willReadFrequently: true});

    let finalWidth = totalWidth;
    let finalHeight = totalHeight;

    if (crop) {
        finalWidth = crop.width;
        finalHeight = crop.height;
    }

    resultCanvas.width = finalWidth * devicePixelRatio;
    resultCanvas.height = finalHeight * devicePixelRatio;

    // Load all images first
    const loadPromises = captures.map(cap => {
        return new Promise(resolve => {
            const img = new Image();
            img.onload = () => resolve({img, cap});
            img.src = cap.dataUrl;
        });
    });

    const loadedImages = await Promise.all(loadPromises);

    for (const {img, cap} of loadedImages) {
        let dx = cap.x * devicePixelRatio;
        let dy = cap.y * devicePixelRatio;

        if (crop) {
            dx -= crop.x * devicePixelRatio;
            dy -= crop.y * devicePixelRatio;
        }

        resultCtx.drawImage(img, dx, dy);
    }

    setupAnnotationCanvas();

    document.getElementById('loading').classList.add('hidden');
    document.getElementById('canvasWrapper').classList.remove('hidden');
}

function setupAnnotationCanvas() {
    annotationCanvas = document.getElementById('annotationCanvas');
    annotationCtx = annotationCanvas.getContext('2d');

    annotationCanvas.width = resultCanvas.width;
    annotationCanvas.height = resultCanvas.height;

    annotationCanvas.addEventListener('mousedown', startAnnotating);
    annotationCanvas.addEventListener('mousemove', drawAnnotation);
    annotationCanvas.addEventListener('mouseup', stopAnnotating);
}

function startAnnotating(e) {
    if (currentTool === 'select') return;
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

    redrawAll();

    annotationCtx.strokeStyle = currentColor;
    annotationCtx.fillStyle = currentColor;
    annotationCtx.lineWidth = 5 * (pageData.devicePixelRatio || 1);

    if (currentTool === 'rectangle') {
        annotationCtx.strokeRect(startX, startY, curX - startX, curY - startY);
    } else if (currentTool === 'arrow') {
        drawArrow(annotationCtx, startX, startY, curX, curY);
    } else if (currentTool === 'blur') {
        annotationCtx.strokeStyle = 'rgba(255,255,255,0.5)';
        annotationCtx.setLineDash([5, 5]);
        annotationCtx.strokeRect(startX, startY, curX - startX, curY - startY);
        annotationCtx.setLineDash([]);
    }
}

function stopAnnotating(e) {
    if (!isDrawing) return;
    isDrawing = false;

    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    const endX = (e.clientX - rect.left) * scaleX;
    const endY = (e.clientY - rect.top) * scaleY;

    const annotation = {
        tool: currentTool,
        x1: startX,
        y1: startY,
        x2: endX,
        y2: endY,
        color: currentColor
    };

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotation.text = text;
            addAnnotation(annotation);
        }
    } else if (currentTool === 'blur') {
        // Capture original image data for undo
        const bx = Math.min(startX, endX);
        const by = Math.min(startY, endY);
        const bw = Math.abs(endX - startX);
        const bh = Math.abs(endY - startY);
        if (bw > 5 && bh > 5) {
            annotation.originalData = resultCtx.getImageData(bx, by, bw, bh);
            applyBlur(bx, by, bw, bh);
            addAnnotation(annotation);
        }
    } else if (Math.abs(endX - startX) > 5 || Math.abs(endY - startY) > 5) {
        addAnnotation(annotation);
    }

    redrawAll();
}

function addAnnotation(ann) {
    annotations.push(ann);
    redoStack = [];
}

function redrawAll() {
    annotationCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);

    annotations.forEach(ann => {
        annotationCtx.strokeStyle = ann.color;
        annotationCtx.fillStyle = ann.color;
        annotationCtx.lineWidth = 5 * (pageData.devicePixelRatio || 1);

        if (ann.tool === 'rectangle') {
            annotationCtx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
        } else if (ann.tool === 'arrow') {
            drawArrow(annotationCtx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.tool === 'text') {
            annotationCtx.font = `${24 * (pageData.devicePixelRatio || 1)}px sans-serif`;
            annotationCtx.fillText(ann.text, ann.x1, ann.y1);
        }
    });
}

function applyBlur(x, y, w, h) {
    const imageData = resultCtx.getImageData(x, y, w, h);
    const pixels = imageData.data;
    const size = 10;

    for (let i = 0; i < h; i += size) {
        for (let j = 0; j < w; j += size) {
            const r = pixels[(i * w + j) * 4];
            const g = pixels[(i * w + j) * 4 + 1];
            const b = pixels[(i * w + j) * 4 + 2];

            for (let k = 0; k < size && i + k < h; k++) {
                for (let l = 0; l < size && j + l < w; l++) {
                    const idx = ((i + k) * w + (j + l)) * 4;
                    pixels[idx] = r;
                    pixels[idx + 1] = g;
                    pixels[idx + 2] = b;
                }
            }
        }
    }
    resultCtx.putImageData(imageData, x, y);
}

function drawArrow(ctx, fromx, fromy, tox, toy) {
    const headlen = 20 * (pageData.devicePixelRatio || 1);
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

document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelector('.tool-btn.active').classList.remove('active');
        btn.classList.add('active');
        currentTool = btn.dataset.tool;
    });
});

document.getElementById('strokeColor').addEventListener('input', (e) => {
    currentColor = e.target.value;
});

document.getElementById('undoBtn').addEventListener('click', () => {
    if (annotations.length === 0) return;
    const last = annotations.pop();
    if (last.tool === 'blur' && last.originalData) {
        resultCtx.putImageData(last.originalData, Math.min(last.x1, last.x2), Math.min(last.y1, last.y2));
    }
    redoStack.push(last);
    redrawAll();
});

document.getElementById('redoBtn').addEventListener('click', () => {
    if (redoStack.length === 0) return;
    const last = redoStack.pop();
    if (last.tool === 'blur') {
        applyBlur(Math.min(last.x1, last.x2), Math.min(last.y1, last.y2), Math.abs(last.x2 - last.x1), Math.abs(last.y2 - last.y1));
    }
    annotations.push(last);
    redrawAll();
});

function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = resultCanvas.width;
    finalCanvas.height = resultCanvas.height;
    const fCtx = finalCanvas.getContext('2d');
    fCtx.drawImage(resultCanvas, 0, 0);
    fCtx.drawImage(annotationCanvas, 0, 0);
    return finalCanvas;
}

function sanitizeFilename(name) {
    return name.replace(/[<>:"/\\|?*]/g, '_');
}

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let name = input.value || 'screenshot_{title}_{date}';

    if (userPaid) {
        name = name.replace(/{title}/g, pageData.title || 'page')
                   .replace(/{url}/g, pageData.url ? new URL(pageData.url).hostname : 'url')
                   .replace(/{date}/g, new Date().toISOString().split('T')[0]);
    } else {
        name = `screenshot_${new Date().getTime()}`;
    }

    name = sanitizeFilename(name);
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
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const canvas = getStitchedCanvas();

    const imgWidth = 210; // A4 mm
    const pageHeight = 297; // A4 mm
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    const doc = new jsPDF('p', 'mm', 'a4');

    // Split into multiple pages if too tall
    const maxPageCanvasHeight = 1500 * (pageData.devicePixelRatio || 1);

    if (canvas.height > maxPageCanvasHeight) {
        let yOffset = 0;
        while (yOffset < canvas.height) {
            const pageCanvas = document.createElement('canvas');
            const pHeight = Math.min(maxPageCanvasHeight, canvas.height - yOffset);
            pageCanvas.width = canvas.width;
            pageCanvas.height = pHeight;
            const pCtx = pageCanvas.getContext('2d');
            pCtx.drawImage(canvas, 0, yOffset, canvas.width, pHeight, 0, 0, canvas.width, pHeight);

            const pImgData = pageCanvas.toDataURL('image/jpeg', 0.8);
            const pImgHeight = (pHeight * imgWidth) / canvas.width;

            if (yOffset > 0) doc.addPage();
            doc.addImage(pImgData, 'JPEG', 0, 0, imgWidth, pImgHeight);

            yOffset += maxPageCanvasHeight;
        }
    } else {
        const imgData = canvas.toDataURL('image/jpeg', 0.8);
        doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight);
    }

    doc.save(getFilename('pdf'));
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

init();
