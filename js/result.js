const extpay = ExtPay('kit');
let userPaid = false;
let currentCaptureData = null;
let annotations = [];
let redoStack = [];
let currentTool = 'pencil';
let isDrawing = false;
let startX, startY;

// Canvas setup
const resultCanvas = document.getElementById('resultCanvas');
const annotationCanvas = document.getElementById('annotationCanvas');
const rCtx = resultCanvas.getContext('2d', { willReadFrequently: true });
const aCtx = annotationCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.body.classList.add('paid');
            document.querySelectorAll('.premium-btn').forEach(btn => {
                btn.classList.remove('premium-btn');
                btn.classList.add('primary-btn');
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

        currentCaptureData = response;
        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = response;

        resultCanvas.width = totalWidth * devicePixelRatio;
        resultCanvas.height = totalHeight * devicePixelRatio;
        annotationCanvas.width = resultCanvas.width;
        annotationCanvas.height = resultCanvas.height;

        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    rCtx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        if (crop) {
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = crop.w;
            tempCanvas.height = crop.h;
            const tempCtx = tempCanvas.getContext('2d');
            tempCtx.drawImage(resultCanvas, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);

            resultCanvas.width = crop.w;
            resultCanvas.height = crop.h;
            rCtx.drawImage(tempCanvas, 0, 0);

            annotationCanvas.width = resultCanvas.width;
            annotationCanvas.height = resultCanvas.height;
        }

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');

        loadHistory();
    });
}

// Annotation Logic
function getMousePos(canvas, e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };
}

annotationCanvas.onmousedown = (e) => {
    isDrawing = true;
    const pos = getMousePos(annotationCanvas, e);
    startX = pos.x;
    startY = pos.y;

    if (currentTool === 'pencil') {
        aCtx.beginPath();
        aCtx.moveTo(startX, startY);
        annotations.push({
            type: 'pencil',
            points: [{x: startX, y: startY}],
            color: '#ff0000',
            width: 3
        });
    }
};

annotationCanvas.onmousemove = (e) => {
    if (!isDrawing) return;
    const pos = getMousePos(annotationCanvas, e);

    aCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAllAnnotations();

    aCtx.strokeStyle = '#ff0000';
    aCtx.lineWidth = 3;
    aCtx.fillStyle = '#ff0000';

    if (currentTool === 'pencil') {
        const lastAnn = annotations[annotations.length - 1];
        lastAnn.points.push({x: pos.x, y: pos.y});
        drawPencil(lastAnn, aCtx);
    } else if (currentTool === 'rect') {
        aCtx.strokeRect(startX, startY, pos.x - startX, pos.y - startY);
    } else if (currentTool === 'arrow') {
        drawArrow(startX, startY, pos.x, pos.y, aCtx);
    } else if (currentTool === 'blur') {
        aCtx.setLineDash([5, 5]);
        aCtx.strokeRect(startX, startY, pos.x - startX, pos.y - startY);
        aCtx.setLineDash([]);
    }
};

annotationCanvas.onmouseup = (e) => {
    if (!isDrawing) return;
    isDrawing = false;
    const pos = getMousePos(annotationCanvas, e);

    if (currentTool === 'rect') {
        annotations.push({
            type: 'rect',
            x: startX, y: startY,
            w: pos.x - startX,
            h: pos.y - startY,
            color: '#ff0000',
            width: 3
        });
    } else if (currentTool === 'arrow') {
        annotations.push({
            type: 'arrow',
            x1: startX, y1: startY,
            x2: pos.x, y2: pos.y,
            color: '#ff0000',
            width: 3
        });
    } else if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotations.push({
                type: 'text',
                x: pos.x, y: pos.y,
                text: text,
                color: '#ff0000',
                size: 24
            });
        }
    } else if (currentTool === 'blur') {
        if (!userPaid) {
            extpay.openPaymentPage();
            return;
        }
        const x = Math.min(startX, pos.x);
        const y = Math.min(startY, pos.y);
        const w = Math.abs(pos.x - startX);
        const h = Math.abs(pos.y - startY);

        if (w > 0 && h > 0) {
            // Store original data for undo
            const originalData = rCtx.getImageData(x, y, w, h);
            applyBlur(x, y, w, h);
            annotations.push({
                type: 'blur',
                x, y, w, h,
                originalData
            });
        }
    }

    redoStack = [];
    aCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAllAnnotations();
};

function drawAllAnnotations() {
    annotations.forEach(ann => {
        aCtx.strokeStyle = ann.color || '#ff0000';
        aCtx.lineWidth = ann.width || 3;
        aCtx.fillStyle = ann.color || '#ff0000';

        if (ann.type === 'pencil') drawPencil(ann, aCtx);
        else if (ann.type === 'rect') aCtx.strokeRect(ann.x, ann.y, ann.w, ann.h);
        else if (ann.type === 'arrow') drawArrow(ann.x1, ann.y1, ann.x2, ann.y2, aCtx);
        else if (ann.type === 'text') {
            aCtx.font = `${ann.size}px Inter, sans-serif`;
            aCtx.fillText(ann.text, ann.x, ann.y);
        }
    });
}

function drawPencil(ann, ctx) {
    ctx.beginPath();
    ctx.moveTo(ann.points[0].x, ann.points[0].y);
    ann.points.forEach(p => ctx.lineTo(p.x, p.y));
    ctx.stroke();
}

function drawArrow(x1, y1, x2, y2, ctx) {
    const headlen = 15;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - headlen * Math.cos(angle - Math.PI / 6), y2 - headlen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headlen * Math.cos(angle + Math.PI / 6), y2 - headlen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
}

function applyBlur(x, y, w, h) {
    // Using CSS filter for professional look
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.filter = 'blur(10px)';
    tempCtx.drawImage(resultCanvas, x, y, w, h, 0, 0, w, h);
    rCtx.drawImage(tempCanvas, x, y);
}

// Tool selection
document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (btn.id === 'undoBtn') {
            undo();
            return;
        }
        if (btn.id === 'redoBtn') {
            redo();
            return;
        }

        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        if (btn.id === 'toolPencil') currentTool = 'pencil';
        else if (btn.id === 'toolRect') currentTool = 'rect';
        else if (btn.id === 'toolArrow') currentTool = 'arrow';
        else if (btn.id === 'toolText') currentTool = 'text';
        else if (btn.id === 'toolBlur') currentTool = 'blur';
    });
});

function undo() {
    if (annotations.length === 0) return;
    const ann = annotations.pop();
    redoStack.push(ann);

    if (ann.type === 'blur') {
        rCtx.putImageData(ann.originalData, ann.x, ann.y);
    }

    aCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAllAnnotations();
}

function redo() {
    if (redoStack.length === 0) return;
    const ann = redoStack.pop();
    annotations.push(ann);

    if (ann.type === 'blur') {
        applyBlur(ann.x, ann.y, ann.w, ann.h);
    }

    aCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAllAnnotations();
}

// History Sidebar
function loadHistory() {
    chrome.runtime.sendMessage({action: 'get_history'}, (history) => {
        const list = document.getElementById('historyList');
        list.innerHTML = '';
        history.forEach(item => {
            const div = document.createElement('div');
            div.className = 'history-item';
            div.onclick = () => {
                window.location.href = `result.html?id=${item.id}`;
            };

            const thumb = document.createElement('img');
            thumb.className = 'history-thumb';
            thumb.src = item.thumbnail;

            const info = document.createElement('div');
            info.className = 'history-info';

            const title = document.createElement('div');
            title.className = 'history-title';
            title.textContent = item.title || 'Untitled';

            const date = document.createElement('div');
            date.className = 'history-date';
            date.textContent = new Date(item.date).toLocaleString();

            info.appendChild(title);
            info.appendChild(date);
            div.appendChild(thumb);
            div.appendChild(info);
            list.appendChild(div);
        });
    });
}

document.getElementById('toggleHistory').onclick = () => {
    document.getElementById('historySidebar').classList.toggle('hidden');
};

document.getElementById('closeHistory').onclick = () => {
    document.getElementById('historySidebar').classList.add('hidden');
};

// Export Logic
function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = resultCanvas.width;
    finalCanvas.height = resultCanvas.height;
    const fCtx = finalCanvas.getContext('2d');
    fCtx.drawImage(resultCanvas, 0, 0);
    fCtx.drawImage(annotationCanvas, 0, 0);
    return finalCanvas;
}

function getFilename(extension) {
    let filename = document.getElementById('filenameInput').value || 'screenshot_{title}_{date}';
    const date = new Date();
    const dateStr = date.toISOString().split('T')[0];
    const timeStr = date.getHours() + '-' + date.getMinutes() + '-' + date.getSeconds();

    filename = filename
        .replace('{title}', (currentCaptureData ? currentCaptureData.title : 'capture').replace(/[/\\?%*:|"<>]/g, '-'))
        .replace('{url}', (currentCaptureData ? currentCaptureData.url : 'url').replace(/[/\\?%*:|"<>]/g, '-'))
        .replace('{date}', dateStr)
        .replace('{time}', timeStr);

    return filename.endsWith('.' + extension) ? filename : filename + '.' + extension;
}

document.getElementById('downloadPng').onclick = () => {
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = canvas.toDataURL('image/png');
    link.click();
};

document.getElementById('downloadPdf').onclick = async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const canvas = getStitchedCanvas();

    const imgWidth = 210; // A4 width in mm
    const pageHeight = 297; // A4 height in mm
    const maxSegmentHeight = 1500; // px

    const doc = new jsPDF('p', 'mm', 'a4');
    let y = 0;

    while (y < canvas.height) {
        const h = Math.min(maxSegmentHeight, canvas.height - y);
        const segmentCanvas = document.createElement('canvas');
        segmentCanvas.width = canvas.width;
        segmentCanvas.height = h;
        const sCtx = segmentCanvas.getContext('2d');
        sCtx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);

        const imgData = segmentCanvas.toDataURL('image/jpeg', 0.9);
        const pdfImgHeight = (h * imgWidth) / canvas.width;

        if (y > 0) doc.addPage();
        doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, pdfImgHeight);

        y += h;
    }

    doc.save(getFilename('pdf'));
};

// Crop Tool
let isCroppingTool = false;
let cStartX, cStartY, cEndX, cEndY;

document.getElementById('cropBtn').onclick = () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    isCroppingTool = true;
    document.getElementById('cropOverlay').classList.remove('hidden');
};

const cropOverlay = document.getElementById('cropOverlay');
const cropArea = document.getElementById('cropArea');

cropOverlay.onmousedown = (e) => {
    cStartX = e.clientX;
    cStartY = e.clientY;
    cropArea.style.left = cStartX + 'px';
    cropArea.style.top = cStartY + 'px';
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
    cropArea.classList.remove('hidden');
};

cropOverlay.onmousemove = (e) => {
    if (e.buttons !== 1) return;
    cEndX = e.clientX;
    cEndY = e.clientY;
    const x = Math.min(cStartX, cEndX);
    const y = Math.min(cStartY, cEndY);
    const w = Math.abs(cEndX - cStartX);
    const h = Math.abs(cEndY - cStartY);
    cropArea.style.left = x + 'px';
    cropArea.style.top = y + 'px';
    cropArea.style.width = w + 'px';
    cropArea.style.height = h + 'px';
};

document.getElementById('confirmCrop').onclick = () => {
    const rect = resultCanvas.getBoundingClientRect();
    const scaleX = resultCanvas.width / rect.width;
    const scaleY = resultCanvas.height / rect.height;

    const x = (Math.min(cStartX, cEndX) - rect.left) * scaleX;
    const y = (Math.min(cStartY, cEndY) - rect.top) * scaleY;
    const w = Math.abs(cEndX - cStartX) * scaleX;
    const h = Math.abs(cEndY - cStartY) * scaleY;

    if (w > 5 && h > 5) {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = w;
        tempCanvas.height = h;
        const tempCtx = tempCanvas.getContext('2d');

        // Draw both layers
        tempCtx.drawImage(resultCanvas, x, y, w, h, 0, 0, w, h);
        tempCtx.drawImage(annotationCanvas, x, y, w, h, 0, 0, w, h);

        resultCanvas.width = w;
        resultCanvas.height = h;
        rCtx.drawImage(tempCanvas, 0, 0);

        annotationCanvas.width = w;
        annotationCanvas.height = h;
        aCtx.clearRect(0, 0, w, h);
        annotations = []; // Clear annotations as they are now baked in or lost
    }

    cancelCrop();
};

document.getElementById('cancelCrop').onclick = cancelCrop;

function cancelCrop() {
    isCroppingTool = false;
    document.getElementById('cropOverlay').classList.add('hidden');
}

document.getElementById('goPremium').onclick = () => {
    extpay.openPaymentPage();
};

// Global hotkeys
window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'z') undo();
    if (e.ctrlKey && e.key === 'y') redo();
});

init();
