const extpay = ExtPay('kit');
let userPaid = false;
let pageData = {url: '', title: '', date: new Date().toLocaleDateString()};

const canvas = document.getElementById('resultCanvas');
const ctx = canvas.getContext('2d');
const annCanvas = document.getElementById('annotationCanvas');
const annCtx = annCanvas.getContext('2d');

let annotations = [];
let currentTool = null;
let isDrawing = false;
let startX, startY;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.premium-feature').forEach(el => {
                if (el.tagName === 'BUTTON' || el.tagName === 'INPUT') {
                    el.placeholder = (el.placeholder || '').replace('(PRO)', '').trim();
                    el.textContent = el.textContent.replace('(PRO)', '').trim();
                }
                if (el.tagName === 'OPTION') {
                    el.textContent = el.textContent.replace('(PRO)', '').trim();
                }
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

        const {captures, totalWidth, totalHeight, devicePixelRatio, crop, url, title} = response;
        pageData.url = url || '';
        pageData.title = title || 'Screenshot';

        canvas.width = totalWidth * devicePixelRatio;
        canvas.height = totalHeight * devicePixelRatio;

        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    ctx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        if (crop) {
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = crop.w;
            tempCanvas.height = crop.h;
            tempCanvas.getContext('2d').drawImage(canvas, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);
            canvas.width = crop.w;
            canvas.height = crop.h;
            ctx.drawImage(tempCanvas, 0, 0);
        }

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');
        setupAnnotationCanvas();
    });
}

function setupAnnotationCanvas() {
    annCanvas.width = canvas.width;
    annCanvas.height = canvas.height;
    annCanvas.style.width = canvas.clientWidth + 'px';
    annCanvas.style.height = canvas.clientHeight + 'px';
}

// Annotation Logic
document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (!userPaid) {
            extpay.openPaymentPage();
            return;
        }
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        if (currentTool === btn.id.replace('tool', '').toLowerCase()) {
            currentTool = null;
        } else {
            currentTool = btn.id.replace('tool', '').toLowerCase();
            btn.classList.add('active');
        }
    });
});

annCanvas.addEventListener('mousedown', (e) => {
    if (!currentTool) return;
    isDrawing = true;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotations.push({
                type: 'text',
                x: startX,
                y: startY,
                text: text,
                color: document.getElementById('toolColor').value
            });
            drawAnnotations();
        }
        isDrawing = false;
    }
});

annCanvas.addEventListener('mousemove', (e) => {
    if (!isDrawing || currentTool === 'text') return;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    const currentX = (e.clientX - rect.left) * scaleX;
    const currentY = (e.clientY - rect.top) * scaleY;

    drawAnnotations();
    drawPreview(currentX, currentY);
});

annCanvas.addEventListener('mouseup', (e) => {
    if (!isDrawing || currentTool === 'text') return;
    isDrawing = false;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    const endX = (e.clientX - rect.left) * scaleX;
    const endY = (e.clientY - rect.top) * scaleY;

    annotations.push({
        type: currentTool,
        startX, startY, endX, endY,
        color: document.getElementById('toolColor').value
    });
    drawAnnotations();
});

function drawAnnotations() {
    annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
    annotations.forEach(ann => {
        annCtx.strokeStyle = ann.color;
        annCtx.fillStyle = ann.color;
        annCtx.lineWidth = 5;

        if (ann.type === 'rect') {
            annCtx.strokeRect(ann.startX, ann.startY, ann.endX - ann.startX, ann.endY - ann.startY);
        } else if (ann.type === 'arrow') {
            drawArrow(annCtx, ann.startX, ann.startY, ann.endX, ann.endY);
        } else if (ann.type === 'text') {
            annCtx.font = '40px Arial';
            annCtx.fillText(ann.text, ann.x, ann.y);
        }
    });
}

function drawPreview(currentX, currentY) {
    annCtx.strokeStyle = document.getElementById('toolColor').value;
    annCtx.fillStyle = document.getElementById('toolColor').value;
    annCtx.lineWidth = 5;

    if (currentTool === 'rect') {
        annCtx.strokeRect(startX, startY, currentX - startX, currentY - startY);
    } else if (currentTool === 'arrow') {
        drawArrow(annCtx, startX, startY, currentX, currentY);
    }
}

function drawArrow(context, fromx, fromy, tox, toy) {
    const headlen = 20;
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

document.getElementById('clearAnnotations').addEventListener('click', () => {
    annotations = [];
    drawAnnotations();
});

// Export and Filename Logic
function getFilename(extension) {
    let filename = document.getElementById('filenameInput').value;
    if (!userPaid || !filename) {
        filename = 'screenshot_{date}';
    }

    filename = filename
        .replace(/{title}/g, pageData.title)
        .replace(/{url}/g, pageData.url.replace(/https?:\/\//, '').split('/')[0])
        .replace(/{date}/g, new Date().toISOString().split('T')[0]);

    return filename.endsWith('.' + extension) ? filename : filename + '.' + extension;
}

document.getElementById('downloadBtn').addEventListener('click', async () => {
    const format = document.getElementById('exportFormat').value;

    if (['jpg', 'webp', 'pdf'].includes(format) && !userPaid) {
        extpay.openPaymentPage();
        return;
    }

    // Merge canvases for export
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = canvas.width;
    exportCanvas.height = canvas.height;
    const exportCtx = exportCanvas.getContext('2d');
    exportCtx.drawImage(canvas, 0, 0);
    exportCtx.drawImage(annCanvas, 0, 0);

    if (format === 'pdf') {
        const { jsPDF } = window.jspdf;
        const imgData = exportCanvas.toDataURL('image/jpeg', 0.9);
        const pdf = new jsPDF('p', 'mm', 'a4');
        const imgProps = pdf.getImageProperties(imgData);
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;
        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
        pdf.save(getFilename('pdf'));
    } else {
        const link = document.createElement('a');
        link.download = getFilename(format);
        link.href = exportCanvas.toDataURL(`image/${format === 'jpg' ? 'jpeg' : format}`, 0.9);
        link.click();
    }
});

// Basic Crop Logic
let isCropping = false;
let cropStartX, cropStartY;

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
    const width = Math.abs(e.clientX - cropStartX);
    const height = Math.abs(e.clientY - cropStartY);
    const left = Math.min(cropStartX, e.clientX);
    const top = Math.min(cropStartY, e.clientY);

    cropArea.style.width = width + 'px';
    cropArea.style.height = height + 'px';
    cropArea.style.left = left + 'px';
    cropArea.style.top = top + 'px';
});

document.getElementById('confirmCrop').addEventListener('click', () => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const cropX = (parseInt(cropArea.style.left) - rect.left) * scaleX;
    const cropY = (parseInt(cropArea.style.top) - rect.top) * scaleY;
    const cropW = parseInt(cropArea.style.width) * scaleX;
    const cropH = parseInt(cropArea.style.height) * scaleY;

    const newCanvas = document.createElement('canvas');
    newCanvas.width = cropW;
    newCanvas.height = cropH;
    newCanvas.getContext('2d').drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    canvas.width = cropW;
    canvas.height = cropH;
    ctx.drawImage(newCanvas, 0, 0);
    setupAnnotationCanvas();
    drawAnnotations();
    cancelCrop();
});

document.getElementById('cancelCrop').addEventListener('click', cancelCrop);

function cancelCrop() {
    isCropping = false;
    document.getElementById('cropOverlay').classList.add('hidden');
    cropArea.classList.add('hidden');
}

document.getElementById('goPremium').addEventListener('click', () => {
    extpay.openPaymentPage();
});

init();
window.addEventListener('resize', setupAnnotationCanvas);
