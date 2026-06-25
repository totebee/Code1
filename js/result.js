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
            });
            document.querySelectorAll('.premium-input').forEach(input => {
                input.placeholder = input.placeholder.replace('(PRO)', '').trim();
            });
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function init() {
    await checkUser();
    loadHistory();

    chrome.runtime.sendMessage({action: 'get_captures'}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>No screenshot data found. Please try again.</p>';
            return;
        }

        const {captures, totalWidth, totalHeight, devicePixelRatio, crop, pageTitle, pageUrl} = response;
        pageData = {title: pageTitle, url: pageUrl};
        const canvas = document.getElementById('resultCanvas');
        const ctx = canvas.getContext('2d', {willReadFrequently: true});

        canvas.width = totalWidth * devicePixelRatio;
        canvas.height = totalHeight * devicePixelRatio;

        const images = [];
        for (const capture of captures) {
            const img = new Image();
            img.src = capture.dataUrl;
            images.push(new Promise(resolve => img.onload = () => resolve({img, x: capture.x, y: capture.y})));
        }

        const loadedImages = await Promise.all(images);
        loadedImages.forEach(({img, x, y}) => {
            ctx.drawImage(img, x * devicePixelRatio, y * devicePixelRatio);
        });

        if (crop) {
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = crop.width * devicePixelRatio;
            tempCanvas.height = crop.height * devicePixelRatio;
            const tempCtx = tempCanvas.getContext('2d');
            tempCtx.drawImage(canvas, crop.x * devicePixelRatio, crop.y * devicePixelRatio, crop.width * devicePixelRatio, crop.height * devicePixelRatio, 0, 0, tempCanvas.width, tempCanvas.height);
            canvas.width = tempCanvas.width;
            canvas.height = tempCanvas.height;
            ctx.drawImage(tempCanvas, 0, 0);
        }

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');

        setupAnnotationCanvas();
    });
}

let annotationCanvas, annotationCtx;
let currentTool = null;
let annotations = [];
let redoStack = [];
let isDrawing = false;
let startPoint = {x: 0, y: 0};

function setupAnnotationCanvas() {
    const baseCanvas = document.getElementById('resultCanvas');
    annotationCanvas = document.getElementById('annotationCanvas');
    annotationCanvas.width = baseCanvas.width;
    annotationCanvas.height = baseCanvas.height;
    annotationCtx = annotationCanvas.getContext('2d');
}

function getMousePos(e) {
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };
}

document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (!userPaid && btn.classList.contains('premium-btn')) {
            extpay.openPaymentPage();
            return;
        }

        if (btn.id === 'undoBtn') { undo(); return; }
        if (btn.id === 'redoBtn') { redo(); return; }
        if (btn.id === 'cropBtn') return; // Handled separately

        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = btn.id.replace('tool', '').toLowerCase();
    });
});

document.getElementById('annotationCanvas').addEventListener('mousedown', (e) => {
    if (!currentTool) return;
    isDrawing = true;
    startPoint = getMousePos(e);
});

document.getElementById('annotationCanvas').addEventListener('mousemove', (e) => {
    if (!isDrawing) return;
    const currentPoint = getMousePos(e);
    render(currentPoint);
});

document.getElementById('annotationCanvas').addEventListener('mouseup', (e) => {
    if (!isDrawing) return;
    isDrawing = false;
    const endPoint = getMousePos(e);

    const annotation = {
        tool: currentTool,
        start: startPoint,
        end: endPoint,
        color: document.getElementById('toolColor').value
    };

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotation.text = text;
            annotations.push(annotation);
            redoStack = [];
        }
    } else {
        const w = Math.abs(annotation.end.x - annotation.start.x);
        const h = Math.abs(annotation.end.y - annotation.start.y);
        if (annotation.tool === 'rect' || annotation.tool === 'arrow' || (w > 0 && h > 0)) {
            annotations.push(annotation);
            redoStack = [];
        }
    }

    render();
});

function render(currentPoint = null) {
    annotationCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);

    annotations.forEach(ann => drawAnnotation(ann));

    if (isDrawing && currentPoint) {
        drawAnnotation({
            tool: currentTool,
            start: startPoint,
            end: currentPoint,
            color: document.getElementById('toolColor').value
        });
    }
}

function drawAnnotation(ann) {
    annotationCtx.strokeStyle = ann.color;
    annotationCtx.fillStyle = ann.color;
    annotationCtx.lineWidth = 5;

    const x = Math.min(ann.start.x, ann.end.x);
    const y = Math.min(ann.start.y, ann.end.y);
    const w = Math.abs(ann.end.x - ann.start.x);
    const h = Math.abs(ann.end.y - ann.start.y);

    if (ann.tool === 'rect') {
        annotationCtx.strokeRect(x, y, w, h);
    } else if (ann.tool === 'arrow') {
        drawArrow(ann.start.x, ann.start.y, ann.end.x, ann.end.y);
    } else if (ann.tool === 'text' && ann.text) {
        annotationCtx.font = '24px Arial';
        annotationCtx.fillText(ann.text, ann.start.x, ann.start.y);
    } else if (ann.tool === 'blur') {
        if (isDrawing) {
            annotationCtx.setLineDash([5, 5]);
            annotationCtx.strokeRect(x, y, w, h);
            annotationCtx.setLineDash([]);
        } else if (w > 0 && h > 0) {
            const baseCanvas = document.getElementById('resultCanvas');
            annotationCtx.save();
            annotationCtx.filter = 'blur(10px)';
            annotationCtx.drawImage(baseCanvas, x, y, w, h, x, y, w, h);
            annotationCtx.restore();
        }
    }
}

function drawArrow(fromx, fromy, tox, toy) {
    const headlen = 15;
    const dx = tox - fromx;
    const dy = toy - fromy;
    const angle = Math.atan2(dy, dx);
    annotationCtx.beginPath();
    annotationCtx.moveTo(fromx, fromy);
    annotationCtx.lineTo(tox, toy);
    annotationCtx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
    annotationCtx.moveTo(tox, toy);
    annotationCtx.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
    annotationCtx.stroke();
}


function undo() {
    if (annotations.length > 0) {
        redoStack.push(annotations.pop());
        render();
    }
}

function redo() {
    if (redoStack.length > 0) {
        annotations.push(redoStack.pop());
        render();
    }
}

let pageData = {title: 'Screenshot', url: ''};

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let name = `screenshot_${new Date().getTime()}`;

    if (userPaid && input.value) {
        name = input.value;
        const now = new Date();
        const date = now.toISOString().split('T')[0];
        const time = now.toTimeString().split(' ')[0].replace(/:/g, '-');

        name = name.replace(/{title}/g, pageData.title)
                   .replace(/{url}/g, pageData.url.replace(/https?:\/\//, '').replace(/\//g, '_'))
                   .replace(/{date}/g, date)
                   .replace(/{time}/g, time);
    }

    // Sanitize filename
    name = name.replace(/[<>:"/\\|?*]/g, '_');

    return name.endsWith('.' + extension) ? name : name + '.' + extension;
}

function getStitchedCanvas() {
    const baseCanvas = document.getElementById('resultCanvas');
    const annotationCanvas = document.getElementById('annotationCanvas');
    const stitchedCanvas = document.createElement('canvas');
    stitchedCanvas.width = baseCanvas.width;
    stitchedCanvas.height = baseCanvas.height;
    const ctx = stitchedCanvas.getContext('2d');
    ctx.drawImage(baseCanvas, 0, 0);
    ctx.drawImage(annotationCanvas, 0, 0);
    return stitchedCanvas;
}

document.getElementById('downloadPng').addEventListener('click', () => {
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = canvas.toDataURL('image/png');
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const canvas = getStitchedCanvas();
    const imgData = canvas.toDataURL('image/jpeg', 0.95);

    const pdfWidth = 210;
    const pdfHeight = 297;
    const imgWidth = pdfWidth;
    const imgHeight = (canvas.height * pdfWidth) / canvas.width;

    const doc = new jsPDF('p', 'mm', 'a4');

    if (imgHeight <= pdfHeight) {
        doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight);
    } else {
        let heightLeft = imgHeight;
        let position = 0;
        let page = 1;

        while (heightLeft > 0) {
            doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
            heightLeft -= pdfHeight;
            position -= pdfHeight;
            if (heightLeft > 0) {
                doc.addPage();
                page++;
            }
        }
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

function loadHistory() {
    chrome.storage.local.get(['captureHistory'], (result) => {
        const historyList = document.getElementById('historyList');
        const history = result.captureHistory || [];

        if (history.length > 0) {
            historyList.innerHTML = '';
            history.forEach(item => {
                const div = document.createElement('div');
                div.className = 'history-item';

                const titleEl = document.createElement('div');
                titleEl.className = 'history-title';
                titleEl.textContent = item.title || 'Untitled';

                const linkEl = document.createElement('a');
                linkEl.className = 'history-url';
                linkEl.href = item.url;
                linkEl.target = '_blank';
                linkEl.textContent = item.url;

                const dateEl = document.createElement('div');
                dateEl.className = 'history-date';
                dateEl.textContent = new Date(item.timestamp).toLocaleString();

                div.appendChild(titleEl);
                div.appendChild(linkEl);
                div.appendChild(dateEl);
                historyList.appendChild(div);
            });
        }
    });
}

init();
