const extpay = ExtPay('kit');
let userPaid = false;
let currentTabInfo = { title: 'screenshot', url: '' };

let annotations = [];
let redoStack = [];
let currentTool = null;
let isDrawing = false;
let startX, startY;

const canvas = document.getElementById('resultCanvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const annotationCanvas = document.getElementById('annotationCanvas');
const actx = annotationCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
        }
    } catch (e) {
        console.error(e);
    }
}

async function init() {
    await checkUser();

    chrome.runtime.sendMessage({action: 'get_captures'}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>No screenshot data found.</p>';
            return;
        }

        const {captures, totalWidth, totalHeight, devicePixelRatio, crop, url, title} = response;
        currentTabInfo = { title, url };

        // Process captures and stitch them
        const stitchedCanvas = document.createElement('canvas');
        stitchedCanvas.width = totalWidth * devicePixelRatio;
        stitchedCanvas.height = totalHeight * devicePixelRatio;
        const sctx = stitchedCanvas.getContext('2d');

        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    sctx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        // Apply crop if exists
        if (crop) {
            canvas.width = crop.width * devicePixelRatio;
            canvas.height = crop.height * devicePixelRatio;
            ctx.drawImage(stitchedCanvas,
                crop.x * devicePixelRatio, crop.y * devicePixelRatio,
                crop.width * devicePixelRatio, crop.height * devicePixelRatio,
                0, 0, canvas.width, canvas.height);
        } else {
            canvas.width = stitchedCanvas.width;
            canvas.height = stitchedCanvas.height;
            ctx.drawImage(stitchedCanvas, 0, 0);
        }

        setupAnnotationCanvas();
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasWrapper').classList.remove('hidden');
    });
}

function setupAnnotationCanvas() {
    annotationCanvas.width = canvas.width;
    annotationCanvas.height = canvas.height;
    annotationCanvas.style.width = canvas.clientWidth + 'px';
    annotationCanvas.style.height = canvas.clientHeight + 'px';
}

window.addEventListener('resize', () => {
    annotationCanvas.style.width = canvas.clientWidth + 'px';
    annotationCanvas.style.height = canvas.clientHeight + 'px';
});

// Tool Selection
document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (!userPaid && btn.id !== 'undoBtn' && btn.id !== 'redoBtn') {
            extpay.openPaymentPage();
            return;
        }

        if (btn.id === 'undoBtn') { undo(); return; }
        if (btn.id === 'redoBtn') { redo(); return; }

        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = btn.id.replace('tool', '').toLowerCase();
    });
});

// Drawing Logic
annotationCanvas.addEventListener('mousedown', (e) => {
    if (!currentTool) return;
    isDrawing = true;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;
});

annotationCanvas.addEventListener('mousemove', (e) => {
    if (!isDrawing) return;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    const currentX = (e.clientX - rect.left) * scaleX;
    const currentY = (e.clientY - rect.top) * scaleY;

    actx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAnnotation(actx, currentTool, startX, startY, currentX, currentY);
});

annotationCanvas.addEventListener('mouseup', (e) => {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    const endX = (e.clientX - rect.left) * scaleX;
    const endY = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'blur') {
        applyBlur(startX, startY, endX, endY);
    } else if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            addAnnotation({ tool: 'text', x1: startX, y1: startY, text: text });
        }
    } else {
        addAnnotation({ tool: currentTool, x1: startX, y1: startY, x2: endX, y2: endY });
    }
    actx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    renderAnnotations();
});

function drawAnnotation(context, tool, x1, y1, x2, y2, text) {
    context.strokeStyle = '#4f46e5';
    context.fillStyle = '#4f46e5';
    context.lineWidth = 4;
    context.lineCap = 'round';

    if (tool === 'arrow') {
        const headlen = 15;
        const angle = Math.atan2(y2 - y1, x2 - x1);
        context.beginPath();
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
        context.stroke();
        context.beginPath();
        context.moveTo(x2, y2);
        context.lineTo(x2 - headlen * Math.cos(angle - Math.PI / 6), y2 - headlen * Math.sin(angle - Math.PI / 6));
        context.lineTo(x2 - headlen * Math.cos(angle + Math.PI / 6), y2 - headlen * Math.sin(angle + Math.PI / 6));
        context.closePath();
        context.fill();
    } else if (tool === 'rect') {
        context.strokeRect(x1, y1, x2 - x1, y2 - y1);
    } else if (tool === 'text') {
        context.font = '24px sans-serif';
        context.fillText(text, x1, y1);
    } else if (tool === 'blur') {
        context.setLineDash([5, 5]);
        context.strokeRect(x1, y1, x2 - x1, y2 - y1);
        context.setLineDash([]);
    }
}

function applyBlur(x1, y1, x2, y2) {
    const x = Math.min(x1, x2);
    const y = Math.min(y1, y2);
    const w = Math.abs(x2 - x1);
    const h = Math.abs(y2 - y1);

    if (w < 5 || h < 5) return;

    // Save original data for undo
    const originalData = ctx.getImageData(x, y, w, h);

    // Simple blur: draw scaled down and then back up
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tctx = tempCanvas.getContext('2d');
    tctx.drawImage(canvas, x, y, w, h, 0, 0, w, h);

    ctx.save();
    ctx.filter = 'blur(10px)';
    ctx.drawImage(tempCanvas, x, y);
    ctx.restore();

    addAnnotation({ tool: 'blur', x, y, w, h, originalData });
}

function addAnnotation(ann) {
    annotations.push(ann);
    redoStack = [];
}

function renderAnnotations() {
    // Note: Blur is destructive to the main canvas, others are on top or we can re-render everything
    // To properly support Undo for Blur, we'd need to keep snapshots or original pixels.
    // For now, let's just draw non-destructive ones.
    actx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    annotations.forEach(ann => {
        if (ann.tool !== 'blur') {
            drawAnnotation(actx, ann.tool, ann.x1, ann.y1, ann.x2, ann.y2, ann.text);
        }
    });
}

function undo() {
    if (annotations.length === 0) return;
    const ann = annotations.pop();
    redoStack.push(ann);

    if (ann.tool === 'blur') {
        ctx.putImageData(ann.originalData, ann.x, ann.y);
    }
    renderAnnotations();
}

function redo() {
    if (redoStack.length === 0) return;
    const ann = redoStack.pop();
    annotations.push(ann);

    if (ann.tool === 'blur') {
        applyBlur(ann.x, ann.y, ann.x + ann.w, ann.y + ann.h);
    }
    renderAnnotations();
}

function getParsedFilename() {
    let filename = document.getElementById('filenameInput').value;
    if (!userPaid || !filename) {
        return `kit_screenshot_${new Date().getTime()}`;
    }

    const date = new Date().toISOString().split('T')[0];
    filename = filename.replace(/{title}/g, currentTabInfo.title);
    filename = filename.replace(/{url}/g, new URL(currentTabInfo.url).hostname);
    filename = filename.replace(/{date}/g, date);

    return filename.replace(/[^a-z0-9_\-]/gi, '_');
}

async function exportImage() {
    const format = document.getElementById('exportFormat').value;

    if (format !== 'png' && !userPaid) {
        extpay.openPaymentPage();
        return;
    }

    // Combine canvases
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const ectx = exportCanvas.getContext('2d');
    ectx.drawImage(canvas, 0, 0);
    ectx.drawImage(annotationCanvas, 0, 0);

    const filename = getParsedFilename();

    if (format === 'pdf') {
        const { jsPDF } = window.jspdf;
        const imgData = exportCanvas.toDataURL('image/jpeg', 0.95);
        const pdf = new jsPDF('p', 'mm', 'a4');
        const imgProps = pdf.getImageProperties(imgData);
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;

        // Multi-page logic
        const pageHeight = pdf.internal.pageSize.getHeight();
        let heightLeft = pdfHeight;
        let position = 0;

        pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, pdfHeight);
        heightLeft -= pageHeight;

        while (heightLeft >= 0) {
            position = heightLeft - pdfHeight;
            pdf.addPage();
            pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, pdfHeight);
            heightLeft -= pageHeight;
        }
        pdf.save(`${filename}.pdf`);
    } else {
        const mimeType = `image/${format === 'jpg' ? 'jpeg' : format}`;
        const dataUrl = exportCanvas.toDataURL(mimeType, 0.9);
        const link = document.createElement('a');
        link.download = `${filename}.${format}`;
        link.href = dataUrl;
        link.click();
    }
}

document.getElementById('downloadBtn').addEventListener('click', exportImage);
document.getElementById('goPremium').addEventListener('click', () => extpay.openPaymentPage());

init();
