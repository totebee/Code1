const extpay = ExtPay('kit');
let userPaid = false;
let pageData = null;

let resultCanvas, resultCtx;
let annotationCanvas, annotationCtx;

let isDrawing = false;
let startX, startY;
let currentTool = 'select';
let annotations = [];
let redoStack = [];

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.premium-only').forEach(el => {
                el.classList.remove('premium-only');
            });
            document.body.classList.add('paid');
        } else {
            document.getElementById('goPremium').classList.remove('hidden');
        }
    } catch (e) {
        console.error(e);
    }
}

async function init() {
    await checkUser();

    chrome.runtime.sendMessage({action: 'get_page_data'}, async (response) => {
        pageData = response;
        if (!pageData) {
            const storage = await chrome.storage.local.get(['pageData']);
            pageData = storage.pageData;
        }

        if (!pageData) {
            document.getElementById('loading').innerHTML = '<p>Error: No screenshot data found.</p>';
            return;
        }

        setupCanvases();
    });
}

async function setupCanvases() {
    resultCanvas = document.getElementById('resultCanvas');
    resultCtx = resultCanvas.getContext('2d', { willReadFrequently: true });
    annotationCanvas = document.getElementById('annotationCanvas');
    annotationCtx = annotationCanvas.getContext('2d');

    const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = pageData;

    let finalWidth = totalWidth;
    let finalHeight = totalHeight;

    if (crop) {
        finalWidth = crop.width;
        finalHeight = crop.height;
    }

    resultCanvas.width = finalWidth * devicePixelRatio;
    resultCanvas.height = finalHeight * devicePixelRatio;
    resultCanvas.style.width = finalWidth + 'px';
    resultCanvas.style.height = finalHeight + 'px';

    annotationCanvas.width = resultCanvas.width;
    annotationCanvas.height = resultCanvas.height;
    annotationCanvas.style.width = resultCanvas.style.width;
    annotationCanvas.style.height = resultCanvas.style.height;

    // Stitch images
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

    document.getElementById('loading').classList.add('hidden');
    setupAnnotationEvents();
    setupExportEvents();
}

function setupAnnotationEvents() {
    const tools = ['toolSelect', 'toolRect', 'toolArrow', 'toolText', 'toolBlur'];
    tools.forEach(id => {
        document.getElementById(id).addEventListener('click', () => {
            if (id === 'toolBlur' && !userPaid) {
                extpay.openPaymentPage();
                return;
            }
            tools.forEach(tid => document.getElementById(tid).classList.remove('active'));
            document.getElementById(id).classList.add('active');
            currentTool = id.replace('tool', '').toLowerCase();
        });
    });

    annotationCanvas.addEventListener('mousedown', startAnnotating);
    window.addEventListener('mousemove', drawAnnotation);
    window.addEventListener('mouseup', stopAnnotating);

    document.getElementById('undoBtn').addEventListener('click', undo);
    document.getElementById('redoBtn').addEventListener('click', redo);

    window.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey) {
            if (e.key === 'z') { if (e.shiftKey) redo(); else undo(); }
            else if (e.key === 'y') { redo(); }
        }
    });
}

function startAnnotating(e) {
    if (currentTool === 'select') return;
    const rect = annotationCanvas.getBoundingClientRect();
    isDrawing = true;
    startX = (e.clientX - rect.left) * (annotationCanvas.width / rect.width);
    startY = (e.clientY - rect.top) * (annotationCanvas.height / rect.height);
}

function drawAnnotation(e) {
    if (!isDrawing) return;
    const rect = annotationCanvas.getBoundingClientRect();
    const currX = (e.clientX - rect.left) * (annotationCanvas.width / rect.width);
    const currY = (e.clientY - rect.top) * (annotationCanvas.height / rect.height);

    renderAll();

    annotationCtx.strokeStyle = '#ff4757';
    annotationCtx.lineWidth = 5;
    annotationCtx.lineJoin = 'round';
    annotationCtx.lineCap = 'round';

    if (currentTool === 'rect') {
        annotationCtx.strokeRect(startX, startY, currX - startX, currY - startY);
    } else if (currentTool === 'arrow') {
        drawArrow(annotationCtx, startX, startY, currX, currY);
    } else if (currentTool === 'blur') {
        annotationCtx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        annotationCtx.fillRect(startX, startY, currX - startX, currY - startY);
        annotationCtx.setLineDash([5, 5]);
        annotationCtx.strokeRect(startX, startY, currX - startX, currY - startY);
        annotationCtx.setLineDash([]);
    }
}

function stopAnnotating(e) {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = annotationCanvas.getBoundingClientRect();
    const endX = (e.clientX - rect.left) * (annotationCanvas.width / rect.width);
    const endY = (e.clientY - rect.top) * (annotationCanvas.height / rect.height);

    if (Math.abs(endX - startX) < 5 && Math.abs(endY - startY) < 5 && currentTool !== 'text') return;

    const newAnnotation = {
        type: currentTool, x1: startX, y1: startY, x2: endX, y2: endY, color: '#ff4757'
    };

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) { newAnnotation.text = text; annotations.push(newAnnotation); }
    } else if (currentTool === 'blur') {
        applyBlur(newAnnotation);
        annotations.push(newAnnotation);
    } else {
        annotations.push(newAnnotation);
    }
    redoStack = [];
    renderAll();
}

function applyBlur(ann) {
    const x = Math.min(ann.x1, ann.x2);
    const y = Math.min(ann.y1, ann.y2);
    const w = Math.abs(ann.x1 - ann.x2);
    const h = Math.abs(ann.y1 - ann.y2);
    ann.originalData = resultCtx.getImageData(x, y, w, h);
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w; tempCanvas.height = h;
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.putImageData(ann.originalData, 0, 0);
    resultCtx.save();
    resultCtx.filter = 'blur(10px)';
    resultCtx.drawImage(tempCanvas, x, y);
    resultCtx.restore();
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

function renderAll() {
    annotationCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    annotations.forEach(ann => {
        annotationCtx.strokeStyle = ann.color;
        annotationCtx.fillStyle = ann.color;
        annotationCtx.lineWidth = 5;
        if (ann.type === 'rect') {
            annotationCtx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
        } else if (ann.type === 'arrow') {
            drawArrow(annotationCtx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.type === 'text') {
            annotationCtx.font = 'bold 30px Arial';
            annotationCtx.fillText(ann.text, ann.x1, ann.y1);
        }
    });
}

function undo() {
    if (annotations.length === 0) return;
    const ann = annotations.pop();
    if (ann.type === 'blur' && ann.originalData) {
        const x = Math.min(ann.x1, ann.x2);
        const y = Math.min(ann.y1, ann.y2);
        resultCtx.putImageData(ann.originalData, x, y);
    }
    redoStack.push(ann);
    renderAll();
}

function redo() {
    if (redoStack.length === 0) return;
    const ann = redoStack.pop();
    if (ann.type === 'blur') applyBlur(ann);
    annotations.push(ann);
    renderAll();
}

// Export logic
function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = resultCanvas.width;
    finalCanvas.height = resultCanvas.height;
    const fctx = finalCanvas.getContext('2d');
    fctx.drawImage(resultCanvas, 0, 0);
    fctx.drawImage(annotationCanvas, 0, 0);
    return finalCanvas;
}

function formatFilename(ext) {
    let filename = document.getElementById('filenameInput').value || 'kit_screenshot_{date}_{time}';
    const date = new Date();
    const dateStr = date.toISOString().split('T')[0];
    const timeStr = date.toLocaleTimeString().replace(/:/g, '-').split(' ')[0];

    if (pageData && pageData.tabInfo) {
        filename = filename.replace(/{title}/g, pageData.tabInfo.title);
        filename = filename.replace(/{url}/g, pageData.tabInfo.url.replace(/https?:\/\//, '').replace(/\//g, '_'));
    }
    filename = filename.replace(/{date}/g, dateStr);
    filename = filename.replace(/{time}/g, timeStr);

    // Sanitize filename
    filename = filename.replace(/[<>:"\/\\|?*]/g, '_');

    return filename + '.' + ext;
}

function setupExportEvents() {
    document.getElementById('downloadPng').addEventListener('click', () => {
        const link = document.createElement('a');
        link.download = formatFilename('png');
        link.href = getStitchedCanvas().toDataURL('image/png');
        link.click();
    });

    document.getElementById('downloadJpg').addEventListener('click', () => {
        if (!userPaid) { extpay.openPaymentPage(); return; }
        const link = document.createElement('a');
        link.download = formatFilename('jpg');
        link.href = getStitchedCanvas().toDataURL('image/jpeg', 0.9);
        link.click();
    });

    document.getElementById('downloadPdf').addEventListener('click', async () => {
        if (!userPaid) { extpay.openPaymentPage(); return; }
        const { jsPDF } = window.jspdf;
        const canvas = getStitchedCanvas();
        const imgData = canvas.toDataURL('image/jpeg', 0.95);

        const imgWidth = 210; // A4
        const pageHeight = 297;
        const imgHeight = (canvas.height * imgWidth) / canvas.width;
        const doc = new jsPDF('p', 'mm', 'a4');

        let heightLeft = imgHeight;
        let position = 0;

        doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;

        while (heightLeft > 0) {
            position = heightLeft - imgHeight;
            doc.addPage();
            doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
            heightLeft -= pageHeight;
        }
        doc.save(formatFilename('pdf'));
    });

    document.getElementById('goPremium').addEventListener('click', () => extpay.openPaymentPage());
}

init();
