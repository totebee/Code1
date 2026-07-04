const extpay = ExtPay('kit');
let userPaid = false;
let currentCapture = null;
let annotations = [];
let redoStack = [];
let currentTool = 'select';
let isDrawing = false;
let startPos = {x: 0, y: 0};

const canvas = document.getElementById('resultCanvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const annCanvas = document.getElementById('annotationCanvas');
const annCtx = annCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.body.classList.add('paid');
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.premium-only').forEach(el => el.classList.remove('premium-only'));
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function init() {
    await checkUser();
    const urlParams = new URLSearchParams(window.location.search);
    const id = urlParams.get('id');

    if (!id) {
        document.getElementById('loading').innerHTML = '<p>No screenshot ID provided.</p>';
        return;
    }

    chrome.runtime.sendMessage({action: 'get_captures', id: id}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>Screenshot not found.</p>';
            return;
        }
        currentCapture = response;
        await renderMainCanvas();
        setupAnnotationCanvas();
        loadHistory();
    });
}

async function renderMainCanvas() {
    const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = currentCapture;

    if (crop) {
        canvas.width = crop.width;
        canvas.height = crop.height;
    } else {
        canvas.width = totalWidth * devicePixelRatio;
        canvas.height = totalHeight * devicePixelRatio;
    }

    for (const capture of captures) {
        await new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                if (crop) {
                    ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
                } else {
                    ctx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                }
                resolve();
            };
            img.src = capture.dataUrl;
        });
    }

    document.getElementById('loading').classList.add('hidden');
    document.getElementById('canvasContainer').classList.remove('hidden');
}

function setupAnnotationCanvas() {
    annCanvas.width = canvas.width;
    annCanvas.height = canvas.height;
    annCanvas.style.width = canvas.clientWidth + 'px';
    annCanvas.style.height = canvas.clientHeight + 'px';

    annCanvas.addEventListener('mousedown', startAnnotation);
    annCanvas.addEventListener('mousemove', drawAnnotation);
    annCanvas.addEventListener('mouseup', endAnnotation);
}

function startAnnotation(e) {
    if (currentTool === 'select') return;
    if (!userPaid && currentTool !== 'select') {
        extpay.openPaymentPage();
        return;
    }

    isDrawing = true;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    startPos = {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };

    if (currentTool === 'brush') {
        annotations.push({
            tool: 'brush',
            points: [startPos],
            color: '#ff0000',
            width: 5
        });
    }
}

function drawAnnotation(e) {
    if (!isDrawing) return;

    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    const currentPos = {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };

    annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
    renderAnnotations();

    annCtx.strokeStyle = '#ff0000';
    annCtx.lineWidth = 5;
    annCtx.lineCap = 'round';

    if (currentTool === 'brush') {
        const lastAnn = annotations[annotations.length - 1];
        lastAnn.points.push(currentPos);
    } else if (currentTool === 'rect') {
        annCtx.strokeRect(startPos.x, startPos.y, currentPos.x - startPos.x, currentPos.y - startPos.y);
    } else if (currentTool === 'arrow') {
        drawArrow(annCtx, startPos.x, startPos.y, currentPos.x, currentPos.y);
    } else if (currentTool === 'blur') {
        annCtx.setLineDash([5, 5]);
        annCtx.strokeRect(startPos.x, startPos.y, currentPos.x - startPos.x, currentPos.y - startPos.y);
        annCtx.setLineDash([]);
    }

    renderAnnotations();
}

function endAnnotation(e) {
    if (!isDrawing) return;
    isDrawing = false;

    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    const endPos = {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };

    if (currentTool === 'rect') {
        annotations.push({
            tool: 'rect',
            x: startPos.x,
            y: startPos.y,
            w: endPos.x - startPos.x,
            h: endPos.y - startPos.y,
            color: '#ff0000',
            width: 5
        });
    } else if (currentTool === 'arrow') {
        annotations.push({
            tool: 'arrow',
            x1: startPos.x,
            y1: startPos.y,
            x2: endPos.x,
            y2: endPos.y,
            color: '#ff0000',
            width: 5
        });
    } else if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotations.push({
                tool: 'text',
                x: endPos.x,
                y: endPos.y,
                text: text,
                color: '#ff0000',
                size: 30
            });
        }
    } else if (currentTool === 'blur') {
        applyBlur(startPos.x, startPos.y, endPos.x - startPos.x, endPos.y - startPos.y);
    }

    redoStack = [];
    renderAnnotations();
}

function renderAnnotations() {
    annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
    annotations.forEach(ann => {
        annCtx.strokeStyle = ann.color || '#ff0000';
        annCtx.fillStyle = ann.color || '#ff0000';
        annCtx.lineWidth = ann.width || 5;
        annCtx.lineCap = 'round';

        if (ann.tool === 'brush') {
            annCtx.beginPath();
            annCtx.moveTo(ann.points[0].x, ann.points[0].y);
            ann.points.forEach(p => annCtx.lineTo(p.x, p.y));
            annCtx.stroke();
        } else if (ann.tool === 'rect') {
            annCtx.strokeRect(ann.x, ann.y, ann.w, ann.h);
        } else if (ann.tool === 'arrow') {
            drawArrow(annCtx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.tool === 'text') {
            annCtx.font = `${ann.size}px Arial`;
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
    // Canvas blur is tricky, we'll apply it to the main canvas directly but save state for undo
    const imageData = ctx.getImageData(x, y, w, h);
    annotations.push({
        tool: 'blur',
        x: x,
        y: y,
        w: w,
        h: h,
        originalData: imageData
    });

    // Simple box blur or CSS filter
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tCtx = tempCanvas.getContext('2d');
    tCtx.putImageData(imageData, 0, 0);

    ctx.save();
    ctx.filter = 'blur(10px)';
    ctx.drawImage(tempCanvas, x, y);
    ctx.restore();
}

document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = btn.dataset.tool;
    });
});

document.getElementById('undoBtn').addEventListener('click', () => {
    if (annotations.length === 0) return;
    const last = annotations.pop();
    if (last.tool === 'blur') {
        ctx.putImageData(last.originalData, last.x, last.y);
    }
    redoStack.push(last);
    renderAnnotations();
});

document.getElementById('redoBtn').addEventListener('click', () => {
    if (redoStack.length === 0) return;
    const last = redoStack.pop();
    if (last.tool === 'blur') {
        applyBlur(last.x, last.y, last.w, last.h);
    } else {
        annotations.push(last);
    }
    renderAnnotations();
});

// Download Logic
function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let name = input.value || `screenshot_${new Date().getTime()}`;

    if (userPaid && currentCapture) {
        name = name.replace('{title}', currentCapture.title)
                   .replace('{url}', new URL(currentCapture.url).hostname)
                   .replace('{date}', new Date().toLocaleDateString().replace(/\//g, '-'))
                   .replace('{time}', new Date().toLocaleTimeString().replace(/:/g, '-'));
    }

    return name.endsWith('.' + extension) ? name : name + '.' + extension;
}

document.getElementById('downloadPng').addEventListener('click', () => {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = canvas.width;
    finalCanvas.height = canvas.height;
    const fCtx = finalCanvas.getContext('2d');
    fCtx.drawImage(canvas, 0, 0);
    fCtx.drawImage(annCanvas, 0, 0);

    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = finalCanvas.toDataURL('image/png');
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = canvas.width;
    finalCanvas.height = canvas.height;
    const fCtx = finalCanvas.getContext('2d');
    fCtx.drawImage(canvas, 0, 0);
    fCtx.drawImage(annCanvas, 0, 0);

    const imgData = finalCanvas.toDataURL('image/jpeg', 0.8);
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = pageWidth;
    const imgHeight = (finalCanvas.height * imgWidth) / finalCanvas.width;

    let heightLeft = imgHeight;
    let position = 0;

    // Split PDF into multiple pages if it's too long
    const maxPageHeight = 1500; // pixels approx for splitting

    pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;

    while (heightLeft >= 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
    }

    pdf.save(getFilename('pdf'));
});

// History
function loadHistory() {
    chrome.runtime.sendMessage({action: 'get_history'}, (history) => {
        const list = document.getElementById('historyList');
        list.innerHTML = '';
        history.forEach(item => {
            const div = document.createElement('div');
            div.className = 'history-item';
            div.innerHTML = `
                <img src="${item.thumbnail}" class="thumb">
                <div class="info">
                    <div class="title">${item.title}</div>
                    <div class="date">${new Date(item.timestamp).toLocaleString()}</div>
                </div>
            `;
            div.onclick = () => {
                window.location.href = `result.html?id=${item.id}`;
            };
            list.appendChild(div);
        });
    });
}

document.getElementById('toggleHistory').addEventListener('click', () => {
    document.getElementById('historySidebar').classList.toggle('hidden');
});

// Crop
let isCropping = false;
let cStartX, cStartY, cEndX, cEndY;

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
    cStartX = e.clientX;
    cStartY = e.clientY;
    cropArea.style.left = cStartX + 'px';
    cropArea.style.top = cStartY + 'px';
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
    cropArea.classList.remove('hidden');
});

cropOverlay.addEventListener('mousemove', (e) => {
    if (!isCropping || e.buttons !== 1) return;
    cEndX = e.clientX;
    cEndY = e.clientY;

    const width = Math.abs(cEndX - cStartX);
    const height = Math.abs(cEndY - cStartY);
    const left = Math.min(cStartX, cEndX);
    const top = Math.min(cStartY, cEndY);

    cropArea.style.width = width + 'px';
    cropArea.style.height = height + 'px';
    cropArea.style.left = left + 'px';
    cropArea.style.top = top + 'px';
});

document.getElementById('confirmCrop').addEventListener('click', () => {
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;

    const cropX = (Math.min(cStartX, cEndX) - rect.left) * scaleX;
    const cropY = (Math.min(cStartY, cEndY) - rect.top) * scaleY;
    const cropW = Math.abs(cEndX - cStartX) * scaleX;
    const cropH = Math.abs(cEndY - cStartY) * scaleY;

    const newCanvas = document.createElement('canvas');
    newCanvas.width = cropW;
    newCanvas.height = cropH;
    const newCtx = newCanvas.getContext('2d');

    // Combine both canvases for the crop
    newCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
    newCtx.drawImage(annCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    canvas.width = cropW;
    canvas.height = cropH;
    ctx.drawImage(newCanvas, 0, 0);

    // Reset annotations after crop
    annotations = [];
    renderAnnotations();
    setupAnnotationCanvas();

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
