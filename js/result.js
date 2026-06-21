const extpay = ExtPay('kit');
let userPaid = false;
let pageData = null;

const resultCanvas = document.getElementById('resultCanvas');
const annotationCanvas = document.getElementById('annotationCanvas');
const resCtx = resultCanvas.getContext('2d', {willReadFrequently: true});
const annCtx = annotationCanvas.getContext('2d');

let currentTool = null;
let annotations = [];
let redoStack = [];
let isDrawing = false;
let startX, startY;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.body.classList.add('paid');
            document.getElementById('goPremium').classList.add('hidden');
        }
    } catch (e) { console.error(e); }
}

async function init() {
    await checkUser();
    chrome.runtime.sendMessage({action: 'get_page_data'}, async (data) => {
        if (!data) return;
        pageData = data;
        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = data;

        if (crop) {
            resultCanvas.width = crop.width * devicePixelRatio;
            resultCanvas.height = crop.height * devicePixelRatio;
        } else {
            resultCanvas.width = totalWidth * devicePixelRatio;
            resultCanvas.height = totalHeight * devicePixelRatio;
        }

        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    if (crop) {
                        resCtx.drawImage(img, crop.x * devicePixelRatio, crop.y * devicePixelRatio, crop.width * devicePixelRatio, crop.height * devicePixelRatio, 0, 0, crop.width * devicePixelRatio, crop.height * devicePixelRatio);
                    } else {
                        resCtx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    }
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        setupAnnotationCanvas();
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasWrapper').classList.remove('hidden');
    });
}

function setupAnnotationCanvas() {
    annotationCanvas.width = resultCanvas.width;
    annotationCanvas.height = resultCanvas.height;
    annotationCanvas.style.width = resultCanvas.clientWidth + 'px';
    annotationCanvas.style.height = resultCanvas.clientHeight + 'px';
}

// Tool Selection
document.querySelectorAll('.tool-btn[id^="tool"]').forEach(btn => {
    btn.addEventListener('click', () => {
        if (btn.classList.contains('premium-only') && !userPaid) {
            extpay.openPaymentPage();
            return;
        }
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

window.addEventListener('mousemove', (e) => {
    if (!isDrawing) return;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    const curX = (e.clientX - rect.left) * scaleX;
    const curY = (e.clientY - rect.top) * scaleY;

    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAnnotations(); // Redraw existing

    // Draw preview
    annCtx.strokeStyle = '#ff0000';
    annCtx.lineWidth = 5;
    if (currentTool === 'rect') {
        annCtx.strokeRect(startX, startY, curX - startX, curY - startY);
    } else if (currentTool === 'arrow') {
        drawArrow(annCtx, startX, startY, curX, curY);
    } else if (currentTool === 'blur') {
        annCtx.setLineDash([5, 5]);
        annCtx.strokeRect(startX, startY, curX - startX, curY - startY);
        annCtx.setLineDash([]);
    }
});

window.addEventListener('mouseup', (e) => {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    const endX = (e.clientX - rect.left) * scaleX;
    const endY = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            addAnnotation({type: 'text', x: startX, y: startY, text: text});
        }
    } else if (currentTool === 'blur') {
        const x = Math.min(startX, endX);
        const y = Math.min(startY, endY);
        const w = Math.abs(endX - startX);
        const h = Math.abs(endY - startY);
        if (w > 5 && h > 5) {
            // Store original data for undo
            const originalData = resCtx.getImageData(x, y, w, h);
            addAnnotation({type: 'blur', x, y, w, h, originalData});
            applyBlur(x, y, w, h);
        }
    } else {
        if (Math.abs(endX - startX) > 5 || Math.abs(endY - startY) > 5) {
            addAnnotation({type: currentTool, x1: startX, y1: startY, x2: endX, y2: endY});
        }
    }
    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAnnotations();
});

function addAnnotation(ann) {
    annotations.push(ann);
    redoStack = [];
}

function drawAnnotations() {
    annotations.forEach(ann => {
        annCtx.strokeStyle = '#ff0000';
        annCtx.fillStyle = '#ff0000';
        annCtx.lineWidth = 5;
        if (ann.type === 'rect') {
            annCtx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
        } else if (ann.type === 'arrow') {
            drawArrow(annCtx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.type === 'text') {
            annCtx.font = 'bold 30px Arial';
            annCtx.fillText(ann.text, ann.x, ann.y);
        }
    });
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

function applyBlur(x, y, w, h) {
    resCtx.filter = 'blur(10px)';
    resCtx.drawImage(resultCanvas, x, y, w, h, x, y, w, h);
    resCtx.filter = 'none';
}

// Undo / Redo
document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('redoBtn').addEventListener('click', redo);

function undo() {
    if (annotations.length === 0) return;
    const last = annotations.pop();
    if (last.type === 'blur') {
        resCtx.putImageData(last.originalData, last.x, last.y);
    }
    redoStack.push(last);
    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAnnotations();
}

function redo() {
    if (redoStack.length === 0) return;
    const last = redoStack.pop();
    if (last.type === 'blur') {
        last.originalData = resCtx.getImageData(last.x, last.y, last.w, last.h);
        applyBlur(last.x, last.y, last.w, last.h);
    }
    annotations.push(last);
    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAnnotations();
}

window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'z') undo();
    if (e.ctrlKey && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) redo();
});

// Export Logic
function getStitchedCanvas() {
    const stitched = document.createElement('canvas');
    stitched.width = resultCanvas.width;
    stitched.height = resultCanvas.height;
    const sCtx = stitched.getContext('2d');

    sCtx.drawImage(resultCanvas, 0, 0);
    // Draw annotations on top
    annotations.forEach(ann => {
        sCtx.strokeStyle = '#ff0000';
        sCtx.fillStyle = '#ff0000';
        sCtx.lineWidth = 5;
        if (ann.type === 'rect') {
            sCtx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
        } else if (ann.type === 'arrow') {
            drawArrow(sCtx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.type === 'text') {
            sCtx.font = 'bold 30px Arial';
            sCtx.fillText(ann.text, ann.x, ann.y);
        }
    });
    return stitched;
}

function sanitizeFilename(name) {
    return name.replace(/[<>:"/\\|?*]/g, '_');
}

function getFilename(ext) {
    let filename = document.getElementById('filenameInput').value || 'kit_capture_{date}_{time}';
    const now = new Date();
    const date = now.toISOString().split('T')[0];
    const time = now.toTimeString().split(' ')[0].replace(/:/g, '-');

    filename = filename.replace(/{title}/g, pageData.title || 'Untitled');
    filename = filename.replace(/{url}/g, pageData.url || 'NoURL');
    filename = filename.replace(/{date}/g, date);
    filename = filename.replace(/{time}/g, time);

    return sanitizeFilename(filename) + '.' + ext;
}

document.getElementById('downloadBtn').addEventListener('click', async () => {
    const format = document.getElementById('exportFormat').value;
    if ((format === 'jpg' || format === 'webp' || format === 'pdf') && !userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const finalCanvas = getStitchedCanvas();
    const filename = getFilename(format === 'pdf' ? 'pdf' : format);

    if (format === 'pdf') {
        const { jsPDF } = window.jspdf;
        const imgData = finalCanvas.toDataURL('image/jpeg', 0.9);
        const pdf = new jsPDF('p', 'px', [finalCanvas.width, Math.min(finalCanvas.height, 1500)]);

        let heightLeft = finalCanvas.height;
        let position = 0;
        const pageHeight = 1500;

        while (heightLeft > 0) {
            if (position !== 0) pdf.addPage([finalCanvas.width, Math.min(heightLeft, pageHeight)]);
            pdf.addImage(imgData, 'JPEG', 0, -position, finalCanvas.width, finalCanvas.height);
            heightLeft -= pageHeight;
            position += pageHeight;
        }
        pdf.save(filename);
    } else {
        const link = document.createElement('a');
        link.download = filename;
        link.href = finalCanvas.toDataURL(`image/${format === 'jpg' ? 'jpeg' : format}`);
        link.click();
    }
});

init();
