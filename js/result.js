const extpay = ExtPay('kit');
let userPaid = false;
let currentCaptureData = null;
let devicePixelRatio = 1;

// Annotation state
let annotations = [];
let redoStack = [];
let currentTool = 'select';
let isDrawing = false;
let startX, startY;

const resultCanvas = document.getElementById('resultCanvas');
const annotationCanvas = document.getElementById('annotationCanvas');
const resCtx = resultCanvas.getContext('2d', {willReadFrequently: true});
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

        currentCaptureData = response;
        devicePixelRatio = response.devicePixelRatio || 1;

        const {captures, totalWidth, totalHeight} = response;

        resultCanvas.width = totalWidth * devicePixelRatio;
        resultCanvas.height = totalHeight * devicePixelRatio;
        annotationCanvas.width = resultCanvas.width;
        annotationCanvas.height = resultCanvas.height;

        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    if (capture.crop) {
                        resCtx.drawImage(
                            img,
                            capture.crop.x * devicePixelRatio,
                            capture.crop.y * devicePixelRatio,
                            capture.crop.width * devicePixelRatio,
                            capture.crop.height * devicePixelRatio,
                            0,
                            0,
                            capture.crop.width * devicePixelRatio,
                            capture.crop.height * devicePixelRatio
                        );
                    } else {
                        resCtx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    }
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');

        setupAnnotationEvents();
        loadHistory();
    });
}

function setupAnnotationEvents() {
    annotationCanvas.addEventListener('mousedown', startAnnotating);
    window.addEventListener('mousemove', drawAnnotation);
    window.addEventListener('mouseup', stopAnnotating);

    document.querySelectorAll('.tool-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (btn.classList.contains('premium-feature') && !userPaid) {
                extpay.openPaymentPage();
                return;
            }
            if (btn.id === 'undoBtn' || btn.id === 'redoBtn') return;

            document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentTool = btn.id.replace('tool', '').toLowerCase();
        });
    });

    document.getElementById('undoBtn').addEventListener('click', undo);
    document.getElementById('redoBtn').addEventListener('click', redo);
}

function startAnnotating(e) {
    if (currentTool === 'select') return;
    isDrawing = true;
    const rect = annotationCanvas.getBoundingClientRect();
    startX = (e.clientX - rect.left) * (annotationCanvas.width / rect.width);
    startY = (e.clientY - rect.top) * (annotationCanvas.height / rect.height);
}

function drawAnnotation(e) {
    if (!isDrawing) return;
    const rect = annotationCanvas.getBoundingClientRect();
    const currentX = (e.clientX - rect.left) * (annotationCanvas.width / rect.width);
    const currentY = (e.clientY - rect.top) * (annotationCanvas.height / rect.height);

    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    renderAnnotations();

    annCtx.strokeStyle = '#2563eb';
    annCtx.lineWidth = 4 * devicePixelRatio;
    annCtx.fillStyle = 'rgba(37, 99, 235, 0.2)';

    if (currentTool === 'rect') {
        annCtx.strokeRect(startX, startY, currentX - startX, currentY - startY);
        annCtx.fillRect(startX, startY, currentX - startX, currentY - startY);
    } else if (currentTool === 'arrow') {
        drawArrow(annCtx, startX, startY, currentX, currentY);
    }
}

function stopAnnotating(e) {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = annotationCanvas.getBoundingClientRect();
    const endX = (e.clientX - rect.left) * (annotationCanvas.width / rect.width);
    const endY = (e.clientY - rect.top) * (annotationCanvas.height / rect.height);

    const annotation = {
        tool: currentTool,
        startX,
        startY,
        endX,
        endY,
        color: '#2563eb',
        width: 4 * devicePixelRatio
    };

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotation.text = text;
            annotations.push(annotation);
            redoStack = [];
        }
    } else if (currentTool === 'blur') {
        const x = Math.min(startX, endX);
        const y = Math.min(startY, endY);
        const w = Math.abs(endX - startX);
        const h = Math.abs(endY - startY);

        // Store original data for undo
        annotation.originalData = resCtx.getImageData(x, y, w, h);
        applyBlur(startX, startY, endX, endY);
        annotations.push(annotation);
        redoStack = [];
    } else if (currentTool === 'rect' || currentTool === 'arrow') {
        annotations.push(annotation);
        redoStack = [];
    }

    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    renderAnnotations();
}

function renderAnnotations() {
    annotations.forEach(ann => {
        annCtx.strokeStyle = ann.color;
        annCtx.lineWidth = ann.width;
        annCtx.fillStyle = 'rgba(37, 99, 235, 0.2)';

        if (ann.tool === 'rect') {
            annCtx.strokeRect(ann.startX, ann.startY, ann.endX - ann.startX, ann.endY - ann.startY);
            annCtx.fillRect(ann.startX, ann.startY, ann.endX - ann.startX, ann.endY - ann.startY);
        } else if (ann.tool === 'arrow') {
            drawArrow(annCtx, ann.startX, ann.startY, ann.endX, ann.endY);
        } else if (ann.tool === 'text') {
            annCtx.fillStyle = ann.color;
            annCtx.font = `${20 * devicePixelRatio}px Arial`;
            annCtx.fillText(ann.text, ann.startX, ann.startY);
        }
    });
}

function drawArrow(ctx, fromX, fromY, toX, toY) {
    const headLength = 20 * devicePixelRatio;
    const angle = Math.atan2(toY - fromY, toX - fromX);
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(toX, toY);
    ctx.lineTo(toX - headLength * Math.cos(angle - Math.PI / 6), toY - headLength * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(toX, toY);
    ctx.lineTo(toX - headLength * Math.cos(angle + Math.PI / 6), toY - headLength * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
}

function undo() {
    if (annotations.length > 0) {
        const ann = annotations.pop();
        redoStack.push(ann);
        if (ann.tool === 'blur') {
            const x = Math.min(ann.startX, ann.endX);
            const y = Math.min(ann.startY, ann.endY);
            resCtx.putImageData(ann.originalData, x, y);
        }
        annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
        renderAnnotations();
    }
}

function redo() {
    if (redoStack.length > 0) {
        const ann = redoStack.pop();
        annotations.push(ann);
        annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
        renderAnnotations();
    }
}

function applyBlur(x1, y1, x2, y2) {
    const x = Math.min(x1, x2);
    const y = Math.min(y1, y2);
    const w = Math.abs(x2 - x1);
    const h = Math.abs(y2 - y1);

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.drawImage(resultCanvas, x, y, w, h, 0, 0, w, h);

    resCtx.filter = 'blur(10px)';
    resCtx.drawImage(tempCanvas, x, y);
    resCtx.filter = 'none';
}

async function loadHistory() {
    const {history = []} = await chrome.storage.local.get('history');
    const historyList = document.getElementById('historyList');
    historyList.innerHTML = '';

    history.forEach(item => {
        const div = document.createElement('div');
        div.className = 'history-item';

        const info = document.createElement('div');
        info.className = 'history-info';

        const title = document.createElement('div');
        title.className = 'history-title';
        title.textContent = item.title;

        const meta = document.createElement('div');
        meta.className = 'history-meta';
        meta.textContent = new Date(item.timestamp).toLocaleString();

        info.appendChild(title);
        info.appendChild(meta);

        const actions = document.createElement('div');
        actions.className = 'history-actions';

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'delete-history';
        deleteBtn.setAttribute('data-id', item.id);
        deleteBtn.textContent = '🗑️';

        actions.appendChild(deleteBtn);

        div.appendChild(info);
        div.appendChild(actions);

        div.addEventListener('click', (e) => {
            if (e.target.classList.contains('delete-history')) return;
            const url = new URL(window.location.href);
            url.searchParams.set('id', item.id);
            window.location.href = url.toString();
        });
        historyList.appendChild(div);
    });

    document.querySelectorAll('.delete-history').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const id = btn.getAttribute('data-id');
            await chrome.runtime.sendMessage({action: 'delete_capture', id: id});
            loadHistory();
        });
    });
}

document.getElementById('toggleHistory').addEventListener('click', () => {
    document.getElementById('historySidebar').classList.toggle('hidden');
});

document.getElementById('closeHistory').addEventListener('click', () => {
    document.getElementById('historySidebar').classList.add('hidden');
});

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    if (userPaid && input.value) {
        let name = input.value;
        const now = new Date();
        name = name.replace('{title}', currentCaptureData?.title || 'Screenshot')
                   .replace('{url}', currentCaptureData?.url || '')
                   .replace('{date}', now.toLocaleDateString().replace(/\//g, '-'))
                   .replace('{time}', now.toLocaleTimeString().replace(/:/g, '-'));

        return name.endsWith('.' + extension) ? name : name + '.' + extension;
    }
    return `kit_screenshot_${new Date().getTime()}.${extension}`;
}

document.getElementById('downloadPng').addEventListener('click', () => {
    // Combine canvases
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = resultCanvas.width;
    finalCanvas.height = resultCanvas.height;
    const fCtx = finalCanvas.getContext('2d');
    fCtx.drawImage(resultCanvas, 0, 0);
    fCtx.drawImage(annotationCanvas, 0, 0);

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
    finalCanvas.width = resultCanvas.width;
    finalCanvas.height = resultCanvas.height;
    const fCtx = finalCanvas.getContext('2d');
    fCtx.drawImage(resultCanvas, 0, 0);
    fCtx.drawImage(annotationCanvas, 0, 0);

    const imgData = finalCanvas.toDataURL('image/jpeg', 0.8);

    const pdfWidth = 210;
    const pdfHeight = 297;
    const imgWidth = pdfWidth;
    const imgHeight = (finalCanvas.height * pdfWidth) / finalCanvas.width;

    const doc = new jsPDF('p', 'mm', 'a4');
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

    doc.save(getFilename('pdf'));
});

// Crop logic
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
    const rect = resultCanvas.getBoundingClientRect();
    const scaleX = resultCanvas.width / rect.width;
    const scaleY = resultCanvas.height / rect.height;

    const x = (Math.min(cStartX, cEndX) - rect.left) * scaleX;
    const y = (Math.min(cStartY, cEndY) - rect.top) * scaleY;
    const w = Math.abs(cEndX - cStartX) * scaleX;
    const h = Math.abs(cEndY - cStartY) * scaleY;

    const tempRes = document.createElement('canvas');
    tempRes.width = w;
    tempRes.height = h;
    tempRes.getContext('2d').drawImage(resultCanvas, x, y, w, h, 0, 0, w, h);

    const tempAnn = document.createElement('canvas');
    tempAnn.width = w;
    tempAnn.height = h;
    tempAnn.getContext('2d').drawImage(annotationCanvas, x, y, w, h, 0, 0, w, h);

    resultCanvas.width = w;
    resultCanvas.height = h;
    resCtx.drawImage(tempRes, 0, 0);

    annotationCanvas.width = w;
    annotationCanvas.height = h;
    annCtx.drawImage(tempAnn, 0, 0);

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
