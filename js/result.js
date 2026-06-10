const extpay = ExtPay('kit');
let userPaid = false;
let pageData = null;

// Annotation state
let annotations = [];
let redoStack = [];
let currentTool = 'select';
let isDrawing = false;
let startX, startY;
let currentAnnotation = null;

const resultCanvas = document.getElementById('resultCanvas');
const annotationCanvas = document.getElementById('annotationCanvas');
const resultCtx = resultCanvas.getContext('2d', { willReadFrequently: true });
const annotationCtx = annotationCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.premium-btn, .premium-input').forEach(el => {
                el.classList.remove('premium-btn', 'premium-input');
            });
            document.querySelectorAll('.dropdown-content button').forEach(btn => {
                btn.textContent = btn.textContent.replace('(PRO)', '').trim();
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

        let finalWidth = totalWidth * devicePixelRatio;
        let finalHeight = totalHeight * devicePixelRatio;

        resultCanvas.width = finalWidth;
        resultCanvas.height = finalHeight;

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

        if (crop) {
            const cropX = crop.x * devicePixelRatio;
            const cropY = crop.y * devicePixelRatio;
            const cropW = crop.width * devicePixelRatio;
            const cropH = crop.height * devicePixelRatio;

            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = cropW;
            tempCanvas.height = cropH;
            tempCanvas.getContext('2d').drawImage(resultCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

            resultCanvas.width = cropW;
            resultCanvas.height = cropH;
            resultCtx.drawImage(tempCanvas, 0, 0);
        }

        setupAnnotationCanvas();
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('editorContainer').classList.remove('hidden');
        setupAnnotationCanvas();
    });
}

function setupAnnotationCanvas() {
    annotationCanvas.width = resultCanvas.width;
    annotationCanvas.height = resultCanvas.height;
    annotationCanvas.style.width = resultCanvas.offsetWidth + 'px';
    annotationCanvas.style.height = resultCanvas.offsetHeight + 'px';
}

annotationCanvas.addEventListener('mousedown', startDrawing);
window.addEventListener('mousemove', draw);
window.addEventListener('mouseup', stopDrawing);

function startDrawing(e) {
    if (currentTool === 'select') return;

    isDrawing = true;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;

    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;

    currentAnnotation = {
        tool: currentTool,
        x: startX,
        y: startY,
        width: 0,
        height: 0,
        color: document.getElementById('colorPicker').value,
        fontSize: parseInt(document.getElementById('fontSize').value)
    };

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            currentAnnotation.text = text;
            annotations.push({...currentAnnotation});
            renderAnnotations();
        }
        isDrawing = false;
    }
}

function draw(e) {
    if (!isDrawing) return;

    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;

    const currentX = (e.clientX - rect.left) * scaleX;
    const currentY = (e.clientY - rect.top) * scaleY;

    currentAnnotation.width = currentX - startX;
    currentAnnotation.height = currentY - startY;

    renderAnnotations();
    drawPreview(currentAnnotation);
}

function stopDrawing() {
    if (!isDrawing) return;
    isDrawing = false;

    if (currentTool === 'blur') {
        applyBlur(currentAnnotation);
    } else {
        annotations.push({...currentAnnotation});
    }

    redoStack = [];
    renderAnnotations();
}

function drawPreview(ann) {
    annotationCtx.strokeStyle = ann.color;
    annotationCtx.fillStyle = ann.color;
    annotationCtx.lineWidth = 4;

    if (ann.tool === 'rectangle') {
        annotationCtx.strokeRect(ann.x, ann.y, ann.width, ann.height);
    } else if (ann.tool === 'arrow') {
        drawArrow(annotationCtx, ann.x, ann.y, ann.x + ann.width, ann.y + ann.height);
    } else if (ann.tool === 'blur') {
        annotationCtx.setLineDash([5, 5]);
        annotationCtx.strokeRect(ann.x, ann.y, ann.width, ann.height);
        annotationCtx.setLineDash([]);
    }
}

function renderAnnotations() {
    annotationCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    annotations.forEach(ann => {
        annotationCtx.strokeStyle = ann.color;
        annotationCtx.fillStyle = ann.color;
        annotationCtx.lineWidth = 4;

        if (ann.tool === 'rectangle') {
            annotationCtx.strokeRect(ann.x, ann.y, ann.width, ann.height);
        } else if (ann.tool === 'arrow') {
            drawArrow(annotationCtx, ann.x, ann.y, ann.x + ann.width, ann.y + ann.height);
        } else if (ann.tool === 'text') {
            annotationCtx.font = `${ann.fontSize}px Arial`;
            annotationCtx.fillText(ann.text, ann.x, ann.y);
        }
    });
}

function drawArrow(ctx, fromX, fromY, toX, toY) {
    const headLength = 15;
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
    const x = Math.min(ann.x, ann.x + ann.width);
    const y = Math.min(ann.y, ann.y + ann.height);
    const w = Math.abs(ann.width);
    const h = Math.abs(ann.height);

    if (w < 1 || h < 1) return;

    const imageData = resultCtx.getImageData(x, y, w, h);
    const originalData = resultCtx.getImageData(x, y, w, h);

    const data = imageData.data;
    for (let i = 0; i < 10; i++) {
        for (let j = 0; j < data.length; j += 4) {
            if (j > 4 && j < data.length - 4) {
                data[j] = (data[j-4] + data[j] + data[j+4]) / 3;
                data[j+1] = (data[j-3] + data[j+1] + data[j+5]) / 3;
                data[j+2] = (data[j-2] + data[j+2] + data[j+6]) / 3;
            }
        }
    }
    resultCtx.putImageData(imageData, x, y);

    annotations.push({
        tool: 'blur',
        x, y, w, h,
        originalData: originalData
    });
}

document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('redoBtn').addEventListener('click', redo);

function undo() {
    if (annotations.length === 0) return;
    const ann = annotations.pop();
    redoStack.push(ann);

    if (ann.tool === 'blur') {
        resultCtx.putImageData(ann.originalData, ann.x, ann.y);
    }
    renderAnnotations();
}

function redo() {
    if (redoStack.length === 0) return;
    const ann = redoStack.pop();

    if (ann.tool === 'blur') {
        applyBlur(ann);
    } else {
        annotations.push(ann);
    }
    renderAnnotations();
}

document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelector('.tool-btn.active').classList.remove('active');
        btn.classList.add('active');
        currentTool = btn.dataset.tool;
    });
});

function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = resultCanvas.width;
    finalCanvas.height = resultCanvas.height;
    const ctx = finalCanvas.getContext('2d');
    ctx.drawImage(resultCanvas, 0, 0);
    ctx.drawImage(annotationCanvas, 0, 0);
    return finalCanvas;
}

function getFilename(ext) {
    let template = document.getElementById('filenameInput').value || '{title} - {date}';
    if (!userPaid) template = 'screenshot_{date}';

    const date = new Date().toISOString().split('T')[0];
    let name = template
        .replace(/{title}/g, pageData?.title || 'capture')
        .replace(/{url}/g, pageData?.url ? new URL(pageData.url).hostname : 'page')
        .replace(/{date}/g, date);

    // Sanitize filename
    return name.replace(/[/\\?%*:|"<>]/g, '-') + '.' + ext;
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
    if (!userPaid) { extpay.openPaymentPage(); return; }

    const { jsPDF } = window.jspdf;
    const canvas = getStitchedCanvas();
    const imgData = canvas.toDataURL('image/jpeg', 0.8);

    const imgWidth = 210; // A4 width mm
    const pageHeight = 297; // A4 height mm
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    const doc = new jsPDF('p', 'mm', 'a4');

    if (imgHeight <= pageHeight) {
        doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight);
    } else {
        // Multi-page PDF
        let heightLeft = imgHeight;
        let position = 0;

        while (heightLeft > 0) {
            doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
            heightLeft -= pageHeight;
            position -= pageHeight;
            if (heightLeft > 0) doc.addPage();
        }
    }

    doc.save(getFilename('pdf'));
});

document.getElementById('goPremium').addEventListener('click', () => extpay.openPaymentPage());

// Dropdown toggle
document.querySelector('.dropdown-toggle').addEventListener('click', (e) => {
    e.stopPropagation();
    document.querySelector('.dropdown-content').classList.toggle('show');
});

window.addEventListener('click', () => {
    document.querySelector('.dropdown-content').classList.remove('show');
});

init();
