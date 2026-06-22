const extpay = ExtPay('kit');
let userPaid = false;
let currentTool = 'cursor';
let annotations = [];
let redoStack = [];
let isDrawing = false;
let startX, startY;
let currentAnnotation = null;

const canvas = document.getElementById('resultCanvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const annCanvas = document.getElementById('annotationCanvas');
const annCtx = annCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.pro-tag').forEach(tag => tag.classList.add('hidden'));
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function init() {
    await checkUser();
    renderHistory();

    chrome.runtime.sendMessage({action: 'get_captures'}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>No screenshot data found. Click a history item or take a new capture.</p>';
            document.getElementById('historyContainer').classList.remove('hidden');
            return;
        }

        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = response;

        // Initial stitching
        const stitchCanvas = document.createElement('canvas');
        stitchCanvas.width = totalWidth * devicePixelRatio;
        stitchCanvas.height = totalHeight * devicePixelRatio;
        const sCtx = stitchCanvas.getContext('2d');

        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    sCtx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        if (crop) {
            canvas.width = crop.width * devicePixelRatio;
            canvas.height = crop.height * devicePixelRatio;
            ctx.drawImage(stitchCanvas,
                crop.x * devicePixelRatio, crop.y * devicePixelRatio,
                crop.width * devicePixelRatio, crop.height * devicePixelRatio,
                0, 0, canvas.width, canvas.height
            );
        } else {
            canvas.width = stitchCanvas.width;
            canvas.height = stitchCanvas.height;
            ctx.drawImage(stitchCanvas, 0, 0);
        }

        setupAnnotationCanvas();
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');
        document.getElementById('historyContainer').classList.remove('hidden');
    });
}

async function renderHistory() {
    if (!userPaid) return;
    const { history } = await chrome.storage.local.get({ history: [] });
    const list = document.getElementById('historyList');
    list.innerHTML = '';

    history.forEach(item => {
        const div = document.createElement('div');
        div.className = 'history-item';

        const info = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = item.title;
        const br = document.createElement('br');
        const small = document.createElement('small');
        small.textContent = `${new Date(item.timestamp).toLocaleString()} - ${item.url}`;

        info.appendChild(strong);
        info.appendChild(br);
        info.appendChild(small);

        const btn = document.createElement('button');
        btn.className = 'btn btn-secondary';
        btn.textContent = 'Open Link';
        btn.onclick = () => window.open(item.url);

        div.appendChild(info);
        div.appendChild(btn);
        list.appendChild(div);
    });
}

function setupAnnotationCanvas() {
    annCanvas.width = canvas.width;
    annCanvas.height = canvas.height;
    annCanvas.style.width = canvas.clientWidth + 'px';
    annCanvas.style.height = canvas.clientHeight + 'px';
    annCanvas.style.pointerEvents = 'auto';

    annCanvas.addEventListener('mousedown', startAnnotating);
    annCanvas.addEventListener('mousemove', drawAnnotation);
    annCanvas.addEventListener('mouseup', stopAnnotating);
}

function startAnnotating(e) {
    if (currentTool === 'cursor') return;
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    isDrawing = true;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;

    currentAnnotation = {
        tool: currentTool,
        startX,
        startY,
        endX: startX,
        endY: startY,
        color: '#2563eb',
        width: 4
    };
}

function drawAnnotation(e) {
    if (!isDrawing) return;

    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    currentAnnotation.endX = (e.clientX - rect.left) * scaleX;
    currentAnnotation.endY = (e.clientY - rect.top) * scaleY;

    renderAll();
}

function stopAnnotating() {
    if (!isDrawing) return;
    isDrawing = false;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (!text) {
            currentAnnotation = null;
            renderAll();
            return;
        }
        currentAnnotation.text = text;
    }

    if (currentAnnotation) {
        if (currentTool === 'blur') {
            applyBlur(currentAnnotation);
        } else {
            annotations.push(currentAnnotation);
        }
        redoStack = [];
    }
    currentAnnotation = null;
    renderAll();
}

function renderAll() {
    annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);

    annotations.forEach(drawSingle);
    if (currentAnnotation) drawSingle(currentAnnotation);
}

function drawSingle(ann) {
    annCtx.strokeStyle = ann.color;
    annCtx.fillStyle = ann.color;
    annCtx.lineWidth = ann.width;
    annCtx.lineCap = 'round';

    if (ann.tool === 'rect') {
        annCtx.strokeRect(ann.startX, ann.startY, ann.endX - ann.startX, ann.endY - ann.startY);
    } else if (ann.tool === 'arrow') {
        drawArrow(annCtx, ann.startX, ann.startY, ann.endX, ann.endY);
    } else if (ann.tool === 'text' && ann.text) {
        annCtx.font = '24px sans-serif';
        annCtx.fillText(ann.text, ann.startX, ann.startY);
    } else if (ann.tool === 'blur' && isDrawing) {
        // Show preview of blur area
        annCtx.setLineDash([5, 5]);
        annCtx.strokeRect(ann.startX, ann.startY, ann.endX - ann.startX, ann.endY - ann.startY);
        annCtx.setLineDash([]);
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

function applyBlur(ann) {
    const x = Math.min(ann.startX, ann.endX);
    const y = Math.min(ann.startY, ann.endY);
    const w = Math.abs(ann.endX - ann.startX);
    const h = Math.abs(ann.endY - ann.startY);

    if (w < 1 || h < 1) return;

    const imageData = ctx.getImageData(x, y, w, h);
    // Simple pixelation for blur
    const size = 10;
    for (let py = 0; py < h; py += size) {
        for (let px = 0; px < w; px += size) {
            const r = imageData.data[((py * w) + px) * 4];
            const g = imageData.data[((py * w) + px) * 4 + 1];
            const b = imageData.data[((py * w) + px) * 4 + 2];

            for (let ny = 0; ny < size && py + ny < h; ny++) {
                for (let nx = 0; nx < size && px + nx < w; nx++) {
                    const idx = (((py + ny) * w) + (px + nx)) * 4;
                    imageData.data[idx] = r;
                    imageData.data[idx + 1] = g;
                    imageData.data[idx + 2] = b;
                }
            }
        }
    }
    // Store original for undo
    ann.originalData = ctx.getImageData(x, y, w, h);
    ctx.putImageData(imageData, x, y);
    annotations.push(ann);
}

// Tool selection
document.querySelectorAll('.annotation-bar .btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.annotation-bar .btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = btn.id.replace('tool', '').toLowerCase();
    });
});

// Undo/Redo
document.getElementById('undoBtn').addEventListener('click', () => {
    if (annotations.length === 0) return;
    const ann = annotations.pop();
    if (ann.tool === 'blur' && ann.originalData) {
        // Restore base canvas from originalData
        const x = Math.min(ann.startX, ann.endX);
        const y = Math.min(ann.startY, ann.endY);
        ctx.putImageData(ann.originalData, x, y);
    }
    redoStack.push(ann);
    renderAll();
});

document.getElementById('redoBtn').addEventListener('click', () => {
    if (redoStack.length === 0) return;
    const ann = redoStack.pop();
    if (ann.tool === 'blur') {
        applyBlur(ann);
    } else {
        annotations.push(ann);
    }
    renderAll();
});

// Crop (already partially implemented in prompt, let's refine)
document.getElementById('cropBtn').addEventListener('click', () => {
    if (!userPaid) { extpay.openPaymentPage(); return; }
    document.getElementById('cropOverlay').classList.remove('hidden');
});

function getFilename(ext) {
    const title = document.title || 'screenshot';
    const date = new Date().toISOString().split('T')[0];
    const time = new Date().toLocaleTimeString().replace(/:/g, '-');
    const url = window.location.href;

    const input = document.getElementById('filenameInput');
    let template = input.value || 'screenshot_{date}_{time}';

    if (!userPaid) {
        template = 'screenshot_{date}_{time}';
    }

    let filename = template
        .replace(/{title}/g, title)
        .replace(/{date}/g, date)
        .replace(/{time}/g, time)
        .replace(/{url}/g, url);

    // Sanitize filename
    filename = filename.replace(/[<>:"/\\|?*]/g, '_');

    return `${filename}.${ext}`;
}

document.getElementById('downloadBtn').addEventListener('click', async () => {
    const format = document.getElementById('formatSelect').value;

    if (format !== 'png' && !userPaid) {
        extpay.openPaymentPage();
        return;
    }

    // Combine canvas and annotations
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = canvas.width;
    finalCanvas.height = canvas.height;
    const fCtx = finalCanvas.getContext('2d');
    fCtx.drawImage(canvas, 0, 0);
    fCtx.drawImage(annCanvas, 0, 0);

    if (format === 'pdf') {
        const { jsPDF } = window.jspdf;
        const imgData = finalCanvas.toDataURL('image/jpeg', 0.95);

        // Multi-page PDF logic
        const imgWidth = 210;
        const pageHeight = 297;
        const imgHeight = (finalCanvas.height * imgWidth) / finalCanvas.width;

        const doc = new jsPDF('p', 'mm', 'a4');
        let heightLeft = imgHeight;
        let position = 0;

        doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;

        while (heightLeft >= 0) {
            position = heightLeft - imgHeight;
            doc.addPage();
            doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
            heightLeft -= pageHeight;
        }
        doc.save(getFilename('pdf'));
    } else {
        const link = document.createElement('a');
        link.download = getFilename(format);
        const mimeType = format === 'jpg' ? 'image/jpeg' : `image/${format}`;
        link.href = finalCanvas.toDataURL(mimeType, 0.9);
        link.click();
    }
});

init();
