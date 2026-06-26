const extpay = ExtPay('kit');
let userPaid = false;
let pageData = {};
let annotations = [];
let redoStack = [];
let currentTool = null;
let isDrawing = false;
let startX, startY;

const resultCanvas = document.getElementById('resultCanvas');
const resCtx = resultCanvas.getContext('2d', { willReadFrequently: true });
const annotationCanvas = document.getElementById('annotationCanvas');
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

        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = response;
        pageData = response.pageData || {};

        // Initial stitching
        resultCanvas.width = totalWidth * devicePixelRatio;
        resultCanvas.height = totalHeight * devicePixelRatio;

        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    resCtx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        // Handle initial crop if any (from Selected Area capture)
        if (crop) {
            const cropW = crop.width * devicePixelRatio;
            const cropH = crop.height * devicePixelRatio;
            const cropX = crop.x * devicePixelRatio;
            const cropY = crop.y * devicePixelRatio;

            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = cropW;
            tempCanvas.height = cropH;
            tempCanvas.getContext('2d').drawImage(resultCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

            resultCanvas.width = cropW;
            resultCanvas.height = cropH;
            resCtx.drawImage(tempCanvas, 0, 0);
        }

        setupAnnotationCanvas();
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('editorContainer').classList.remove('hidden');
    });
}

function setupAnnotationCanvas() {
    annotationCanvas.width = resultCanvas.width;
    annotationCanvas.height = resultCanvas.height;
    annotationCanvas.style.width = resultCanvas.clientWidth + 'px';
    annotationCanvas.style.height = resultCanvas.clientHeight + 'px';
}

window.addEventListener('resize', () => {
    annotationCanvas.style.width = resultCanvas.clientWidth + 'px';
    annotationCanvas.style.height = resultCanvas.clientHeight + 'px';
});

// Tool Selection
document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (btn.id === 'undoBtn' || btn.id === 'redoBtn') return;

        if (btn.classList.contains('premium-feature') && !userPaid) {
            extpay.openPaymentPage();
            return;
        }

        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = btn.id.replace('tool-', '');
    });
});

// Drawing Logic
annotationCanvas.addEventListener('mousedown', startAnnotating);
annotationCanvas.addEventListener('mousemove', drawAnnotation);
annotationCanvas.addEventListener('mouseup', endAnnotating);

function getMousePos(e) {
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };
}

function startAnnotating(e) {
    if (!currentTool || currentTool === 'crop') return;
    isDrawing = true;
    const pos = getMousePos(e);
    startX = pos.x;
    startY = pos.y;
}

function drawAnnotation(e) {
    if (!isDrawing) return;
    const pos = getMousePos(e);
    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    renderAllAnnotations();

    annCtx.strokeStyle = '#2563eb';
    annCtx.lineWidth = 5;

    const width = pos.x - startX;
    const height = pos.y - startY;

    if (currentTool === 'rect') {
        annCtx.strokeRect(startX, startY, width, height);
    } else if (currentTool === 'highlight') {
        annCtx.fillStyle = 'rgba(255, 255, 0, 0.3)';
        annCtx.fillRect(startX, startY, width, height);
    } else if (currentTool === 'blur') {
        annCtx.setLineDash([5, 5]);
        annCtx.strokeRect(startX, startY, width, height);
        annCtx.setLineDash([]);
    }
}

function endAnnotating(e) {
    if (!isDrawing) return;
    isDrawing = false;
    const pos = getMousePos(e);

    const annotation = {
        tool: currentTool,
        startX: startX,
        startY: startY,
        endX: pos.x,
        endY: pos.y,
        width: pos.x - startX,
        height: pos.y - startY
    };

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotation.text = text;
            addAnnotation(annotation);
        }
    } else if (Math.abs(annotation.width) > 5 || Math.abs(annotation.height) > 5) {
        if (currentTool === 'blur') {
            // Process blur on result canvas immediately for persistence?
            // Actually, keep it in annotations for undo/redo
            annotation.imageData = resCtx.getImageData(
                Math.min(startX, pos.x),
                Math.min(startY, pos.y),
                Math.abs(annotation.width),
                Math.abs(annotation.height)
            );
        }
        addAnnotation(annotation);
    }

    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    renderAllAnnotations();
}

function addAnnotation(ann) {
    annotations.push(ann);
    redoStack = [];
    renderAllAnnotations();
}

function renderAllAnnotations() {
    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    annotations.forEach(ann => {
        annCtx.strokeStyle = '#2563eb';
        annCtx.lineWidth = 5;

        if (ann.tool === 'rect') {
            annCtx.strokeRect(ann.startX, ann.startY, ann.width, ann.height);
        } else if (ann.tool === 'highlight') {
            annCtx.fillStyle = 'rgba(255, 255, 0, 0.3)';
            annCtx.fillRect(ann.startX, ann.startY, ann.width, ann.height);
        } else if (ann.tool === 'text') {
            annCtx.font = '30px Arial';
            annCtx.fillStyle = '#2563eb';
            annCtx.fillText(ann.text, ann.startX, ann.startY);
        } else if (ann.tool === 'blur') {
            applyBlur(ann);
        }
    });
}

function applyBlur(ann) {
    const x = Math.min(ann.startX, ann.endX);
    const y = Math.min(ann.startY, ann.endY);
    const w = Math.abs(ann.width);
    const h = Math.abs(ann.height);

    // Simple pixelated blur
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tCtx = tempCanvas.getContext('2d');

    tCtx.drawImage(resultCanvas, x, y, w, h, 0, 0, w, h);

    annCtx.save();
    annCtx.filter = 'blur(10px)';
    annCtx.drawImage(tempCanvas, x, y);
    annCtx.restore();
}

// Undo/Redo
document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('redoBtn').addEventListener('click', redo);

function undo() {
    if (annotations.length > 0) {
        redoStack.push(annotations.pop());
        renderAllAnnotations();
    }
}

function redo() {
    if (redoStack.length > 0) {
        annotations.push(redoStack.pop());
        renderAllAnnotations();
    }
}

window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'z') undo();
    if (e.ctrlKey && e.key === 'y') redo();
});

// Export Logic
function getFilename(ext) {
    let name = document.getElementById('filenameInput').value;
    if (!userPaid || !name) {
        const now = new Date();
        name = `screenshot_${now.getFullYear()}${(now.getMonth()+1).toString().padStart(2,'0')}${now.getDate().toString().padStart(2,'0')}_${now.getHours().toString().padStart(2,'0')}${now.getMinutes().toString().padStart(2,'0')}`;
    } else {
        // Tag replacement
        const now = new Date();
        name = name.replace('{title}', pageData.title || 'page')
                   .replace('{url}', (pageData.url || 'url').replace(/https?:\/\//, '').replace(/\//g, '_'))
                   .replace('{date}', now.toISOString().split('T')[0])
                   .replace('{time}', now.toTimeString().split(' ')[0].replace(/:/g, '-'));
    }
    return name.replace(/[<>:"/\\|?*]/g, '_') + '.' + ext;
}

function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = resultCanvas.width;
    finalCanvas.height = resultCanvas.height;
    const fCtx = finalCanvas.getContext('2d');

    // Draw base
    fCtx.drawImage(resultCanvas, 0, 0);

    // We need to apply blurs to the base image data for the export because filter on annotation canvas might not be enough if we just drawImage
    // Actually, we can just draw the annotation canvas on top if it contains the blurs
    fCtx.drawImage(annotationCanvas, 0, 0);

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
    if (!userPaid) { extpay.openPaymentPage(); return; }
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

    const imgWidth = 210; // A4 width in mm
    const pageHeight = 297; // A4 height in mm
    const canvasAspectRatio = canvas.height / canvas.width;
    const imgHeight = imgWidth * canvasAspectRatio;

    const doc = new jsPDF('p', 'mm', 'a4');

    if (imgHeight <= pageHeight) {
        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight);
    } else {
        // Multi-page logic
        let heightLeft = imgHeight;
        let position = 0;
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;

        // Max height per page to avoid huge dataUrls
        const canvasPageHeight = (pageHeight * canvas.width) / imgWidth;
        pageCanvas.height = canvasPageHeight;
        const pCtx = pageCanvas.getContext('2d');

        while (heightLeft > 0) {
            pCtx.clearRect(0, 0, pageCanvas.width, pageCanvas.height);
            pCtx.drawImage(canvas, 0, position * (canvas.width / imgWidth), canvas.width, canvasPageHeight, 0, 0, canvas.width, canvasPageHeight);

            const imgData = pageCanvas.toDataURL('image/jpeg', 0.95);
            doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, Math.min(pageHeight, heightLeft));

            heightLeft -= pageHeight;
            position -= pageHeight;
            if (heightLeft > 0) doc.addPage();
        }
    }

    doc.save(getFilename('pdf'));
});

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

// Crop Logic
document.getElementById('cropBtn').addEventListener('click', () => {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    document.getElementById('cropOverlay').classList.remove('hidden');
});

const cropOverlay = document.getElementById('cropOverlay');
const cropArea = document.getElementById('cropArea');
let cStartX, cStartY, cEndX, cEndY;

cropOverlay.addEventListener('mousedown', (e) => {
    cStartX = e.clientX;
    cStartY = e.clientY;
    cropArea.style.left = cStartX + 'px';
    cropArea.style.top = cStartY + 'px';
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
});

cropOverlay.addEventListener('mousemove', (e) => {
    if (e.buttons !== 1) return;
    cEndX = e.clientX;
    cEndY = e.clientY;
    const left = Math.min(cStartX, cEndX);
    const top = Math.min(cStartY, cEndY);
    const w = Math.abs(cEndX - cStartX);
    const h = Math.abs(cEndY - cStartY);
    cropArea.style.left = left + 'px';
    cropArea.style.top = top + 'px';
    cropArea.style.width = w + 'px';
    cropArea.style.height = h + 'px';
});

document.getElementById('confirmCrop').addEventListener('click', () => {
    const rect = resultCanvas.getBoundingClientRect();
    const scaleX = resultCanvas.width / rect.width;
    const scaleY = resultCanvas.height / rect.height;

    const x = (Math.min(cStartX, cEndX) - rect.left) * scaleX;
    const y = (Math.min(cStartY, cEndY) - rect.top) * scaleY;
    const w = Math.abs(cEndX - cStartX) * scaleX;
    const h = Math.abs(cEndY - cStartY) * scaleY;

    if (w < 10 || h < 10) return;

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    tempCanvas.getContext('2d').drawImage(getStitchedCanvas(), x, y, w, h, 0, 0, w, h);

    resultCanvas.width = w;
    resultCanvas.height = h;
    resCtx.drawImage(tempCanvas, 0, 0);

    annotations = []; // Reset annotations after crop for simplicity
    redoStack = [];
    setupAnnotationCanvas();
    document.getElementById('cropOverlay').classList.add('hidden');
});

document.getElementById('cancelCrop').addEventListener('click', () => {
    document.getElementById('cropOverlay').classList.add('hidden');
});

init();
