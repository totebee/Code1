const extpay = ExtPay('kit');
let userPaid = false;
let pageData = null;

// Annotation State
let currentTool = 'select';
let isDrawing = false;
let startX, startY;
let annotations = [];
let redoStack = [];
let currentAnnotation = null;

const resultCanvas = document.getElementById('resultCanvas');
const annotationCanvas = document.getElementById('annotationCanvas');
const resCtx = resultCanvas.getContext('2d', { willReadFrequently: true });
const annCtx = annotationCanvas.getContext('2d');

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

    chrome.runtime.sendMessage({action: 'get_captures'}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>No screenshot data found. Please try again.</p>';
            return;
        }

        pageData = response;
        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = response;

        // Initialize Canvases
        resultCanvas.width = (crop ? crop.width : totalWidth) * devicePixelRatio;
        resultCanvas.height = (crop ? crop.height : totalHeight) * devicePixelRatio;
        annotationCanvas.width = resultCanvas.width;
        annotationCanvas.height = resultCanvas.height;

        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    let dx = capture.x * devicePixelRatio;
                    let dy = capture.y * devicePixelRatio;

                    if (crop) {
                        dx -= crop.x * devicePixelRatio;
                        dy -= crop.y * devicePixelRatio;
                    }

                    resCtx.drawImage(img, dx, dy);
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('editorContainer').classList.remove('hidden');

        setupAnnotationCanvas();
        setupExportListeners();
    });
}

function setupAnnotationCanvas() {
    annotationCanvas.addEventListener('mousedown', startAction);
    annotationCanvas.addEventListener('mousemove', moveAction);
    annotationCanvas.addEventListener('mouseup', endAction);

    // Toolbar tool selection
    document.querySelectorAll('.tool-btn[id^="tool"]').forEach(btn => {
        btn.addEventListener('click', () => {
            if (btn.classList.contains('premium-feature') && !userPaid) {
                extpay.openPaymentPage();
                return;
            }
            document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentTool = btn.id.replace('tool', '').toLowerCase();
        });
    });

    document.getElementById('undoBtn').addEventListener('click', undo);
    document.getElementById('redoBtn').addEventListener('click', redo);

    // Settings Modal
    const settingsBtn = document.getElementById('settingsBtn');
    const settingsModal = document.getElementById('settingsModal');
    const closeSettings = document.getElementById('closeSettings');
    const saveSettings = document.getElementById('saveSettings');

    settingsBtn.addEventListener('click', () => {
        if (!userPaid) {
            extpay.openPaymentPage();
            return;
        }
        settingsModal.classList.remove('hidden');
    });

    closeSettings.addEventListener('click', () => settingsModal.classList.add('hidden'));

    saveSettings.addEventListener('click', () => {
        const template = document.getElementById('filenameTemplate').value;
        chrome.storage.local.set({ filenameTemplate: template });
        settingsModal.classList.add('hidden');
    });

    chrome.storage.local.get(['filenameTemplate'], (result) => {
        if (result.filenameTemplate) {
            document.getElementById('filenameTemplate').value = result.filenameTemplate;
        }
    });
}

function startAction(e) {
    if (currentTool === 'select') return;

    isDrawing = true;
    const rect = annotationCanvas.getBoundingClientRect();
    const scale = annotationCanvas.width / rect.width;
    startX = (e.clientX - rect.left) * scale;
    startY = (e.clientY - rect.top) * scale;

    currentAnnotation = {
        tool: currentTool,
        startX,
        startY,
        points: [{x: startX, y: startY}],
        color: '#4f46e5',
        width: 4
    };
}

function moveAction(e) {
    if (!isDrawing) return;

    const rect = annotationCanvas.getBoundingClientRect();
    const scale = annotationCanvas.width / rect.width;
    const currentX = (e.clientX - rect.left) * scale;
    const currentY = (e.clientY - rect.top) * scale;

    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAnnotations();
    drawPreview(currentX, currentY);
}

function endAction(e) {
    if (!isDrawing) return;
    isDrawing = false;

    const rect = annotationCanvas.getBoundingClientRect();
    const scale = annotationCanvas.width / rect.width;
    const endX = (e.clientX - rect.left) * scale;
    const endY = (e.clientY - rect.top) * scale;

    currentAnnotation.endX = endX;
    currentAnnotation.endY = endY;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (!text) {
            annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
            drawAnnotations();
            return;
        }
        currentAnnotation.text = text;
    }

    if (currentTool === 'blur') {
        applyBlur(currentAnnotation);
    }

    annotations.push(currentAnnotation);
    redoStack = [];
    updateUndoRedoButtons();

    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAnnotations();
}

function drawAnnotations() {
    annotations.forEach(ann => {
        if (ann.tool !== 'blur') {
            drawShape(annCtx, ann);
        }
    });
}

function drawPreview(currentX, currentY) {
    const previewAnn = { ...currentAnnotation, endX: currentX, endY: currentY };
    drawShape(annCtx, previewAnn);
}

function drawShape(ctx, ann) {
    ctx.strokeStyle = ann.color;
    ctx.fillStyle = ann.color;
    ctx.lineWidth = ann.width;
    ctx.lineCap = 'round';

    const width = ann.endX - ann.startX;
    const height = ann.endY - ann.startY;

    switch (ann.tool) {
        case 'rect':
            ctx.strokeRect(ann.startX, ann.startY, width, height);
            break;
        case 'arrow':
            drawArrow(ctx, ann.startX, ann.startY, ann.endX, ann.endY);
            break;
        case 'text':
            ctx.font = 'bold 32px Arial';
            ctx.fillText(ann.text || 'Text', ann.startX, ann.startY);
            break;
        case 'blur':
            ctx.setLineDash([5, 5]);
            ctx.strokeRect(ann.startX, ann.startY, width, height);
            ctx.setLineDash([]);
            break;
    }
}

function drawArrow(ctx, fromX, fromY, toX, toY) {
    const headLength = 20;
    const angle = Math.atan2(toY - fromY, toX - fromX);

    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    ctx.lineTo(toX - headLength * Math.cos(angle - Math.PI / 6), toY - headLength * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(toX, toY);
    ctx.lineTo(toX - headLength * Math.cos(angle + Math.PI / 6), toY - headLength * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
}

function applyBlur(ann) {
    const x = Math.min(ann.startX, ann.endX);
    const y = Math.min(ann.startY, ann.endY);
    const w = Math.abs(ann.endX - ann.startX);
    const h = Math.abs(ann.endY - ann.startY);

    if (w < 1 || h < 1) return;

    const originalData = resCtx.getImageData(x, y, w, h);
    ann.originalData = originalData;

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.drawImage(resultCanvas, x, y, w, h, 0, 0, w, h);

    resCtx.filter = 'blur(10px)';
    resCtx.drawImage(tempCanvas, x, y);
    resCtx.filter = 'none';
}

function undo() {
    if (annotations.length === 0) return;
    const last = annotations.pop();

    if (last.tool === 'blur' && last.originalData) {
        const x = Math.min(last.startX, last.endX);
        const y = Math.min(last.startY, last.endY);
        resCtx.putImageData(last.originalData, x, y);
    }

    redoStack.push(last);
    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAnnotations();
    updateUndoRedoButtons();
}

function redo() {
    if (redoStack.length === 0) return;
    const next = redoStack.pop();

    if (next.tool === 'blur') {
        applyBlur(next);
    }

    annotations.push(next);
    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAnnotations();
    updateUndoRedoButtons();
}

function updateUndoRedoButtons() {
    document.getElementById('undoBtn').disabled = annotations.length === 0;
    document.getElementById('redoBtn').disabled = redoStack.length === 0;
}

// Export & Customization Logic
function setupExportListeners() {
    document.getElementById('downloadPng').addEventListener('click', () => download('image/png', 'png'));
    document.getElementById('downloadJpg').addEventListener('click', () => {
        if (!userPaid) return extpay.openPaymentPage();
        download('image/jpeg', 'jpg');
    });
    document.getElementById('downloadWebp').addEventListener('click', () => {
        if (!userPaid) return extpay.openPaymentPage();
        download('image/webp', 'webp');
    });
    document.getElementById('downloadPdf').addEventListener('click', () => {
        if (!userPaid) return extpay.openPaymentPage();
        downloadPdf();
    });
}

function formatFilename(extension) {
    const customName = document.getElementById('filenameInput').value;
    const template = document.getElementById('filenameTemplate').value || 'screenshot_{title}_{date}';

    let name = userPaid && customName ? customName : template;

    const now = new Date();
    const date = now.toISOString().split('T')[0];
    const time = now.toTimeString().split(' ')[0].replace(/:/g, '-');

    name = name.replace(/{title}/g, pageData.pageTitle || 'page')
               .replace(/{url}/g, (pageData.pageUrl || 'url').replace(/https?:\/\//, '').replace(/\//g, '_'))
               .replace(/{date}/g, date)
               .replace(/{time}/g, time);

    // Sanitize filename
    name = name.replace(/[<>:"/\\|?*]/g, '_').trim();

    return `${name}.${extension}`;
}

function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = resultCanvas.width;
    finalCanvas.height = resultCanvas.height;
    const fCtx = finalCanvas.getContext('2d');

    fCtx.drawImage(resultCanvas, 0, 0);
    fCtx.drawImage(annotationCanvas, 0, 0);

    return finalCanvas;
}

function download(mimeType, extension) {
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = formatFilename(extension);
    link.href = canvas.toDataURL(mimeType, 0.9);
    link.click();
}

async function downloadPdf() {
    const { jsPDF } = window.jspdf;
    const canvas = getStitchedCanvas();
    const imgData = canvas.toDataURL('image/jpeg', 0.85);

    const pdfWidth = 210; // A4 in mm
    const pdfHeight = 297;
    const imgWidth = pdfWidth;
    const imgHeight = (canvas.height * pdfWidth) / canvas.width;

    const doc = new jsPDF('p', 'mm', 'a4');

    if (imgHeight <= pdfHeight) {
        doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight);
    } else {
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
    }

    doc.save(formatFilename('pdf'));
}

init();
