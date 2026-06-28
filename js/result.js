const extpay = ExtPay('kit');
let userPaid = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.body.classList.add('paid');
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

    const urlParams = new URLSearchParams(window.location.search);
    const captureId = urlParams.get('id');

    chrome.runtime.sendMessage({action: 'get_captures', id: captureId}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>No screenshot data found. Please try again.</p>';
            return;
        }

        const {captures, totalWidth, totalHeight, devicePixelRatio, crop, title, url} = response;
        if (title) pageData.title = title;
        if (url) pageData.url = url;
        const canvas = document.getElementById('resultCanvas');
        const ctx = canvas.getContext('2d');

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
            const cropCanvas = document.createElement('canvas');
            cropCanvas.width = crop.width * devicePixelRatio;
            cropCanvas.height = crop.height * devicePixelRatio;
            const cropCtx = cropCanvas.getContext('2d');
            cropCtx.drawImage(canvas,
                crop.x * devicePixelRatio, crop.y * devicePixelRatio, crop.width * devicePixelRatio, crop.height * devicePixelRatio,
                0, 0, cropCanvas.width, cropCanvas.height
            );
            canvas.width = cropCanvas.width;
            canvas.height = cropCanvas.height;
            ctx.drawImage(cropCanvas, 0, 0);
        }

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');
        setupAnnotationCanvas();
        loadHistory();
    });
}

function loadHistory() {
    chrome.storage.local.get(['history'], (data) => {
        const history = data.history || [];
        if (history.length > 0) {
            document.getElementById('historySidebar').classList.remove('hidden');
            const list = document.getElementById('historyList');
            list.innerHTML = '';
            history.forEach(item => {
                const li = document.createElement('li');
                const a = document.createElement('a');
                a.href = `result.html?id=${item.id}`;
                a.textContent = item.title || 'No Title';
                li.appendChild(a);
                list.appendChild(li);
            });
        }
    });
}

let annotations = [];
let redoStack = [];
let currentTool = null;
const annCanvas = document.getElementById('annotationCanvas');
const annCtx = annCanvas.getContext('2d');

function setupAnnotationCanvas() {
    const resCanvas = document.getElementById('resultCanvas');
    annCanvas.width = resCanvas.width;
    annCanvas.height = resCanvas.height;
    annCanvas.style.width = resCanvas.offsetWidth + 'px';
    annCanvas.style.height = resCanvas.offsetHeight + 'px';
}

function drawAnnotations() {
    annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
    annotations.forEach(ann => {
        annCtx.strokeStyle = '#2563eb';
        annCtx.lineWidth = 5;
        annCtx.fillStyle = '#2563eb';

        if (ann.type === 'rect') {
            annCtx.strokeRect(ann.x, ann.y, ann.w, ann.h);
        } else if (ann.type === 'arrow') {
            drawArrow(annCtx, ann.x, ann.y, ann.x + ann.w, ann.y + ann.h);
        } else if (ann.type === 'text') {
            annCtx.font = '30px Arial';
            annCtx.fillText(ann.text, ann.x, ann.y);
        } else if (ann.type === 'blur') {
            // Blur is already applied to resultCanvas on finalization for now
            // or handled differently. Let's stick to non-destructive later.
        }
    });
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

let isDrawing = false;
let startAnnX, startAnnY;

annCanvas.addEventListener('mousedown', (e) => {
    if (!currentTool || !userPaid) return;
    isDrawing = true;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    startAnnX = (e.clientX - rect.left) * scaleX;
    startAnnY = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotations.push({type: 'text', x: startAnnX, y: startAnnY, text: text});
            drawAnnotations();
        }
        isDrawing = false;
    }
});

annCanvas.addEventListener('mousemove', (e) => {
    if (!isDrawing || !currentTool) return;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    const currX = (e.clientX - rect.left) * scaleX;
    const currY = (e.clientY - rect.top) * scaleY;

    drawAnnotations();
    annCtx.strokeStyle = '#2563eb';
    annCtx.lineWidth = 5;

    if (currentTool === 'rect') {
        annCtx.strokeRect(startAnnX, startAnnY, currX - startAnnX, currY - startAnnY);
    } else if (currentTool === 'arrow') {
        drawArrow(annCtx, startAnnX, startAnnY, currX, currY);
    } else if (currentTool === 'blur') {
        annCtx.setLineDash([5, 5]);
        annCtx.strokeRect(startAnnX, startAnnY, currX - startAnnX, currY - startAnnY);
        annCtx.setLineDash([]);
    }
});

annCanvas.addEventListener('mouseup', (e) => {
    if (!isDrawing || !currentTool) return;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    const currX = (e.clientX - rect.left) * scaleX;
    const currY = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'blur') {
        applyBlur(startAnnX, startAnnY, currX - startAnnX, currY - startAnnY);
    } else {
        annotations.push({
            type: currentTool,
            x: startAnnX,
            y: startAnnY,
            w: currX - startAnnX,
            h: currY - startAnnY
        });
    }

    isDrawing = false;
    redoStack = [];
    drawAnnotations();
});

function applyBlur(x, y, w, h) {
    const resCanvas = document.getElementById('resultCanvas');
    const resCtx = resCanvas.getContext('2d', {willReadFrequently: true});

    // Normalize coordinates
    const nx = w < 0 ? x + w : x;
    const ny = h < 0 ? y + h : y;
    const nw = Math.abs(w);
    const nh = Math.abs(h);

    const imageData = resCtx.getImageData(nx, ny, nw, nh);
    const originalData = resCtx.getImageData(nx, ny, nw, nh); // Store for undo

    // Simple pixelation as blur
    const size = 10;
    for (let py = 0; py < nh; py += size) {
        for (let px = 0; px < nw; px += size) {
            const r = imageData.data[(py * nw + px) * 4];
            const g = imageData.data[(py * nw + px) * 4 + 1];
            const b = imageData.data[(py * nw + px) * 4 + 2];
            const a = imageData.data[(py * nw + px) * 4 + 3];

            for (let dy = 0; dy < size && py + dy < nh; dy++) {
                for (let dx = 0; dx < size && px + dx < nw; dx++) {
                    const index = ((py + dy) * nw + (px + dx)) * 4;
                    imageData.data[index] = r;
                    imageData.data[index + 1] = g;
                    imageData.data[index + 2] = b;
                    imageData.data[index + 3] = a;
                }
            }
        }
    }
    resCtx.putImageData(imageData, nx, ny);
    annotations.push({type: 'blur', x: nx, y: ny, w: nw, h: nh, originalData: originalData});
}

document.querySelectorAll('.annotation-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (!userPaid) {
            extpay.openPaymentPage();
            return;
        }
        document.querySelectorAll('.annotation-btn').forEach(b => b.classList.remove('active'));
        if (currentTool === btn.id.replace('Btn', '')) {
            currentTool = null;
        } else {
            currentTool = btn.id.replace('Btn', '');
            btn.classList.add('active');
        }
    });
});

document.getElementById('undoBtn').addEventListener('click', () => {
    if (annotations.length === 0) return;
    const last = annotations.pop();
    redoStack.push(last);
    if (last.type === 'blur') {
        const resCanvas = document.getElementById('resultCanvas');
        const resCtx = resCanvas.getContext('2d');
        resCtx.putImageData(last.originalData, last.x, last.y);
    }
    drawAnnotations();
});

let pageData = {title: 'Screenshot', url: ''};

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let name = `screenshot_${new Date().getTime()}`;

    if (userPaid && input.value) {
        name = input.value;
        const now = new Date();
        name = name.replace(/{title}/g, pageData.title)
                    .replace(/{url}/g, pageData.url)
                    .replace(/{date}/g, now.toLocaleDateString().replace(/\//g, '-'))
                    .replace(/{time}/g, now.toLocaleTimeString().replace(/:/g, '-'));
    }

    // Sanitize filename
    name = name.replace(/[<>:"/\\|?*]/g, '_');

    return name.endsWith('.' + extension) ? name : name + '.' + extension;
}

function getStitchedCanvas() {
    const resCanvas = document.getElementById('resultCanvas');
    const stitched = document.createElement('canvas');
    stitched.width = resCanvas.width;
    stitched.height = resCanvas.height;
    const ctx = stitched.getContext('2d');
    ctx.drawImage(resCanvas, 0, 0);
    ctx.drawImage(annCanvas, 0, 0);
    return stitched;
}

function downloadImage(format) {
    if (format !== 'png' && !userPaid) {
        extpay.openPaymentPage();
        return;
    }
    const stitched = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename(format);
    link.href = stitched.toDataURL(`image/${format === 'jpg' ? 'jpeg' : format}`);
    link.click();
}

document.getElementById('downloadPng').addEventListener('click', () => downloadImage('png'));
document.getElementById('downloadJpg').addEventListener('click', () => downloadImage('jpg'));
document.getElementById('downloadWebp').addEventListener('click', () => downloadImage('webp'));

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const stitched = getStitchedCanvas();

    const imgWidth = 210; // A4 width in mm
    const pageHeight = 297; // A4 height in mm
    const canvasHeightInMm = (stitched.height * imgWidth) / stitched.width;

    const doc = new jsPDF('p', 'mm', 'a4');

    let heightLeft = canvasHeightInMm;
    let position = 0;

    // Use JPEG for PDF to keep size manageable
    const imgData = stitched.toDataURL('image/jpeg', 0.8);

    doc.addImage(imgData, 'JPEG', 0, position, imgWidth, canvasHeightInMm);
    heightLeft -= pageHeight;

    while (heightLeft > 0) {
        position = heightLeft - canvasHeightInMm;
        doc.addPage();
        doc.addImage(imgData, 'JPEG', 0, position, imgWidth, canvasHeightInMm);
        heightLeft -= pageHeight;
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
