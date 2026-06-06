const extpay = ExtPay('kit');
let userPaid = false;
let pageData = null;

// Drawing state
let currentTool = 'pointer';
let isDrawing = false;
let startX, startY;
let annotations = [];
let redoStack = [];

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.premium-feature').forEach(el => {
                el.classList.remove('premium-feature');
                if (el.placeholder) el.placeholder = el.placeholder.replace('(PRO)', '').trim();
                if (el.textContent) el.textContent = el.textContent.replace('(PRO)', '').trim();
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
        const ctx = canvas.getContext('2d');

        canvas.width = totalWidth * devicePixelRatio;
        canvas.height = totalHeight * devicePixelRatio;

        // Ensure all images are loaded before proceeding
        const imagePromises = captures.map(capture => {
            return new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    ctx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        });

        await Promise.all(imagePromises);

        if (crop) {
            performCrop(crop.x * devicePixelRatio, crop.y * devicePixelRatio, crop.width * devicePixelRatio, crop.height * devicePixelRatio);
        }

        setupAnnotationCanvas();

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');
    });
}

function setupAnnotationCanvas() {
    const baseCanvas = document.getElementById('resultCanvas');
    const annoCanvas = document.getElementById('annotationCanvas');
    annoCanvas.width = baseCanvas.width;
    annoCanvas.height = baseCanvas.height;

    annoCanvas.addEventListener('mousedown', startAnnotating);
    window.addEventListener('mousemove', drawAnnotation);
    window.addEventListener('mouseup', stopAnnotating);
}

function startAnnotating(e) {
    if (currentTool === 'pointer') return;
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const rect = e.target.getBoundingClientRect();
    const scaleX = e.target.width / rect.width;
    const scaleY = e.target.height / rect.height;

    isDrawing = true;
    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;
}

function drawAnnotation(e) {
    if (!isDrawing) return;
    const annoCanvas = document.getElementById('annotationCanvas');
    const ctx = annoCanvas.getContext('2d');
    const rect = annoCanvas.getBoundingClientRect();
    const scaleX = annoCanvas.width / rect.width;
    const scaleY = annoCanvas.height / rect.height;

    const currentX = (e.clientX - rect.left) * scaleX;
    const currentY = (e.clientY - rect.top) * scaleY;

    renderAll();

    ctx.strokeStyle = document.getElementById('colorPicker').value;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 5;

    drawTool(ctx, currentTool, startX, startY, currentX, currentY);
}

function drawTool(ctx, tool, x1, y1, x2, y2, isFinal = false) {
    if (tool === 'rect') {
        ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
    } else if (tool === 'arrow') {
        drawArrow(ctx, x1, y1, x2, y2);
    } else if (tool === 'text' && isFinal) {
        const text = prompt('Enter text:');
        if (text) {
            ctx.font = '30px Arial';
            ctx.fillText(text, x1, y1);
            annotations.push({tool, x1, y1, text, color: ctx.fillStyle});
        }
        return;
    } else if (tool === 'blur') {
        const baseCanvas = document.getElementById('resultCanvas');
        ctx.filter = 'blur(10px)';
        ctx.drawImage(baseCanvas, x1, y1, x2 - x1, y2 - y1, x1, y1, x2 - x1, y2 - y1);
        ctx.filter = 'none';
    }

    if (isFinal && tool !== 'text') {
        annotations.push({tool, x1, y1, x2, y2, color: ctx.strokeStyle});
        redoStack = []; // Clear redo stack on new action
    }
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

function stopAnnotating(e) {
    if (!isDrawing) return;
    isDrawing = false;

    const annoCanvas = document.getElementById('annotationCanvas');
    const rect = annoCanvas.getBoundingClientRect();
    const scaleX = annoCanvas.width / rect.width;
    const scaleY = annoCanvas.height / rect.height;

    const endX = (e.clientX - rect.left) * scaleX;
    const endY = (e.clientY - rect.top) * scaleY;

    const ctx = annoCanvas.getContext('2d');
    ctx.strokeStyle = document.getElementById('colorPicker').value;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 5;

    drawTool(ctx, currentTool, startX, startY, endX, endY, true);
    renderAll();
}

function renderAll() {
    const annoCanvas = document.getElementById('annotationCanvas');
    const ctx = annoCanvas.getContext('2d');
    ctx.clearRect(0, 0, annoCanvas.width, annoCanvas.height);

    annotations.forEach(anno => {
        ctx.strokeStyle = anno.color;
        ctx.fillStyle = anno.color;
        ctx.lineWidth = 5;
        if (anno.tool === 'text') {
            ctx.font = '30px Arial';
            ctx.fillText(anno.text, anno.x1, anno.y1);
        } else if (anno.tool === 'blur') {
            const baseCanvas = document.getElementById('resultCanvas');
            ctx.filter = 'blur(10px)';
            ctx.drawImage(baseCanvas, anno.x1, anno.y1, anno.x2 - anno.x1, anno.y2 - anno.y1, anno.x1, anno.y1, anno.x2 - anno.x1, anno.y2 - anno.y1);
            ctx.filter = 'none';
        } else {
            drawTool(ctx, anno.tool, anno.x1, anno.y1, anno.x2, anno.y2);
        }
    });
}

// Tool switching
document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (btn.classList.contains('premium-feature')) {
            extpay.openPaymentPage();
            return;
        }
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = btn.id.replace('btn', '').toLowerCase();
    });
});

document.getElementById('undoBtn').addEventListener('click', () => {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    if (annotations.length > 0) {
        redoStack.push(annotations.pop());
        renderAll();
    }
});

document.getElementById('redoBtn').addEventListener('click', () => {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    if (redoStack.length > 0) {
        annotations.push(redoStack.pop());
        renderAll();
    }
});

// Filename Logic
function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let name = input.value || 'screenshot_{title}_{date}';

    if (userPaid) {
        const date = new Date().toISOString().split('T')[0];
        name = name.replace(/{title}/g, pageData?.title || 'page')
                   .replace(/{url}/g, pageData?.url?.split('//')[1]?.split('/')[0] || 'site')
                   .replace(/{date}/g, date);
    } else {
        name = `screenshot_${new Date().getTime()}`;
    }

    return name.endsWith('.' + extension) ? name : name + '.' + extension;
}

// Export Logic
function getMergedCanvas() {
    const baseCanvas = document.getElementById('resultCanvas');
    const annoCanvas = document.getElementById('annotationCanvas');
    const merged = document.createElement('canvas');
    merged.width = baseCanvas.width;
    merged.height = baseCanvas.height;
    const ctx = merged.getContext('2d');
    ctx.drawImage(baseCanvas, 0, 0);
    ctx.drawImage(annoCanvas, 0, 0);
    return merged;
}

document.getElementById('downloadPng').addEventListener('click', (e) => {
    e.preventDefault();
    const canvas = getMergedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = canvas.toDataURL('image/png');
    link.click();
});

document.getElementById('downloadJpg').addEventListener('click', (e) => {
    e.preventDefault();
    if (!userPaid) { extpay.openPaymentPage(); return; }
    const canvas = getMergedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('jpg');
    link.href = canvas.toDataURL('image/jpeg', 0.9);
    link.click();
});

document.getElementById('downloadWebp').addEventListener('click', (e) => {
    e.preventDefault();
    if (!userPaid) { extpay.openPaymentPage(); return; }
    const canvas = getMergedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('webp');
    link.href = canvas.toDataURL('image/webp', 0.9);
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async (e) => {
    e.preventDefault();
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const canvas = getMergedCanvas();
    const imgData = canvas.toDataURL('image/jpeg', 0.8);

    // Standard A4 dimensions
    const pdfWidth = 210; // mm
    const pdfPageHeight = 297; // mm

    // Scale image to A4 width
    const imgWidth = pdfWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    const doc = new jsPDF('p', 'mm', 'a4');
    let heightLeft = imgHeight;
    let position = 0;

    // Add first page
    doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
    heightLeft -= pdfPageHeight;

    // Add subsequent pages if image is longer than one A4 page
    while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        doc.addPage();
        doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
        heightLeft -= pdfPageHeight;
    }

    doc.save(getFilename('pdf'));
});

// Crop Logic
function performCrop(x, y, w, h) {
    const canvas = document.getElementById('resultCanvas');
    const newCanvas = document.createElement('canvas');
    newCanvas.width = w;
    newCanvas.height = h;
    const newCtx = newCanvas.getContext('2d');
    newCtx.drawImage(canvas, x, y, w, h, 0, 0, w, h);
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(newCanvas, 0, 0);
}

document.getElementById('cropBtn').addEventListener('click', () => {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    document.getElementById('cropOverlay').classList.remove('hidden');
});

const cropOverlay = document.getElementById('cropOverlay');
const cropArea = document.getElementById('cropArea');
let isCropping = false;
let cropStartX, cropStartY;

cropOverlay.addEventListener('mousedown', (e) => {
    isCropping = true;
    cropStartX = e.clientX;
    cropStartY = e.clientY;
    cropArea.style.left = cropStartX + 'px';
    cropArea.style.top = cropStartY + 'px';
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
    cropArea.classList.remove('hidden');
});

cropOverlay.addEventListener('mousemove', (e) => {
    if (!isCropping) return;
    const w = Math.abs(e.clientX - cropStartX);
    const h = Math.abs(e.clientY - cropStartY);
    cropArea.style.width = w + 'px';
    cropArea.style.height = h + 'px';
    cropArea.style.left = Math.min(e.clientX, cropStartX) + 'px';
    cropArea.style.top = Math.min(e.clientY, cropStartY) + 'px';
});

cropOverlay.addEventListener('mouseup', () => {
    isCropping = false;
});

document.getElementById('confirmCrop').addEventListener('click', () => {
    const canvas = document.getElementById('resultCanvas');
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const crect = cropArea.getBoundingClientRect();
    const x = (crect.left - rect.left) * scaleX;
    const y = (crect.top - rect.top) * scaleY;
    const w = crect.width * scaleX;
    const h = crect.height * scaleY;

    performCrop(x, y, w, h);

    // Resize annotation canvas too
    const annoCanvas = document.getElementById('annotationCanvas');
    annoCanvas.width = w;
    annoCanvas.height = h;
    annotations = []; // Clear annotations as they won't line up
    renderAll();

    document.getElementById('cropOverlay').classList.add('hidden');
});

document.getElementById('cancelCrop').addEventListener('click', () => {
    document.getElementById('cropOverlay').classList.add('hidden');
});

init();
