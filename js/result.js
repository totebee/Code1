const extpay = ExtPay('kit');
let isPremium = false;
let currentData = null;
let baseCanvas, baseCtx;
let annotCanvas, annotCtx;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        if (user.paid) {
            isPremium = true;
            document.body.classList.add('paid');
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function init() {
    await checkUser();

    const urlParams = new URLSearchParams(window.location.search);
    const id = urlParams.get('id');
    const view = urlParams.get('view');

    if (view === 'history') {
        toggleHistory(true);
    }

    chrome.runtime.sendMessage({action: 'get_captures', id: id}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>No screenshot data found. <a href="#" id="retryHistory">Check history</a></p>';
            document.getElementById('retryHistory').addEventListener('click', () => toggleHistory(true));
            return;
        }
        setupEditor(response);
    });
}

async function setupEditor(data) {
    currentData = data;
    const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = data;

    baseCanvas = document.getElementById('resultCanvas');
    baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true });
    annotCanvas = document.getElementById('annotationCanvas');
    annotCtx = annotCanvas.getContext('2d');

    const width = (crop ? crop.width : totalWidth) * devicePixelRatio;
    const height = (crop ? crop.height : totalHeight) * devicePixelRatio;

    baseCanvas.width = width;
    baseCanvas.height = height;
    annotCanvas.width = width;
    annotCanvas.height = height;

    for (const capture of captures) {
        await new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                let dx = capture.x * devicePixelRatio;
                let dy = capture.y * devicePixelRatio;

                if (crop) {
                    dx -= crop.x * devicePixelRatio;
                    dy -= crop.y * devicePixelRatio;
                }

                baseCtx.drawImage(img, dx, dy);
                resolve();
            };
            img.src = capture.dataUrl;
        });
    }

    document.getElementById('loading').classList.add('hidden');
    document.getElementById('canvasWrapper').classList.remove('hidden');

    setupAnnotationCanvas();
}

let currentTool = 'select';
let annotations = [];
let redoStack = [];
let isDrawing = false;
let startX, startY;

function setupAnnotationCanvas() {
    annotCanvas.addEventListener('mousedown', startAnnotation);
    annotCanvas.addEventListener('mousemove', drawAnnotation);
    annotCanvas.addEventListener('mouseup', endAnnotation);

    document.querySelectorAll('.tool-btn[id^="tool"]').forEach(btn => {
        btn.addEventListener('click', () => {
            if (btn.classList.contains('premium-only') && !isPremium) {
                extpay.openPaymentPage();
                return;
            }
            document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentTool = btn.id.replace('tool', '').toLowerCase();
        });
    });

    document.getElementById('undoBtn').addEventListener('click', undo);
    document.getElementById('redoBtn').addEventListener('click', redo);
}

function startAnnotation(e) {
    if (currentTool === 'select') return;
    isDrawing = true;
    const rect = annotCanvas.getBoundingClientRect();
    startX = e.clientX - rect.left;
    startY = e.clientY - rect.top;
}

function drawAnnotation(e) {
    if (!isDrawing) return;
    const rect = annotCanvas.getBoundingClientRect();
    const curX = e.clientX - rect.left;
    const curY = e.clientY - rect.top;

    annotCtx.clearRect(0, 0, annotCanvas.width, annotCanvas.height);
    renderAnnotations();

    annotCtx.strokeStyle = document.getElementById('colorPicker').value;
    annotCtx.lineWidth = parseInt(document.getElementById('strokeWidth').value);
    annotCtx.setLineDash([]);

    if (currentTool === 'rect') {
        annotCtx.strokeRect(startX, startY, curX - startX, curY - startY);
    } else if (currentTool === 'text') {
        annotCtx.font = `${annotCtx.lineWidth * 5}px sans-serif`;
        annotCtx.fillStyle = annotCtx.strokeStyle;
        annotCtx.fillText('Type here...', startX, startY);
    } else if (currentTool === 'blur') {
        annotCtx.setLineDash([5, 5]);
        annotCtx.strokeRect(startX, startY, curX - startX, curY - startY);
    }
}

async function endAnnotation(e) {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = annotCanvas.getBoundingClientRect();
    const endX = e.clientX - rect.left;
    const endY = e.clientY - rect.top;

    const color = document.getElementById('colorPicker').value;
    const size = parseInt(document.getElementById('strokeWidth').value);

    if (currentTool === 'rect') {
        addAnnotation({ type: 'rect', x: startX, y: startY, w: endX - startX, h: endY - startY, color, size });
    } else if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            addAnnotation({ type: 'text', x: startX, y: startY, text, color, size });
        }
    } else if (currentTool === 'blur') {
        const x = Math.min(startX, endX);
        const y = Math.min(startY, endY);
        const w = Math.abs(endX - startX);
        const h = Math.abs(endY - startY);
        if (w > 0 && h > 0) {
            const imageData = baseCtx.getImageData(x, y, w, h);
            addAnnotation({ type: 'blur', x, y, w, h, originalData: imageData });
            applyBlur(x, y, w, h);
        }
    }

    annotCtx.clearRect(0, 0, annotCanvas.width, annotCanvas.height);
    renderAnnotations();
    updateUndoRedoButtons();
}

function addAnnotation(ann) {
    annotations.push(ann);
    redoStack = [];
}

function renderAnnotations() {
    annotations.forEach(ann => {
        annotCtx.strokeStyle = ann.color;
        annotCtx.fillStyle = ann.color;
        annotCtx.lineWidth = ann.size;
        annotCtx.setLineDash([]);

        if (ann.type === 'rect') {
            annotCtx.strokeRect(ann.x, ann.y, ann.w, ann.h);
        } else if (ann.type === 'text') {
            annotCtx.font = `${ann.size * 5}px sans-serif`;
            annotCtx.fillText(ann.text, ann.x, ann.y);
        }
    });
}

function applyBlur(x, y, w, h) {
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.drawImage(baseCanvas, x, y, w, h, 0, 0, w, h);

    baseCtx.save();
    baseCtx.filter = 'blur(10px)';
    baseCtx.drawImage(tempCanvas, x, y);
    baseCtx.restore();
}

function undo() {
    if (annotations.length === 0) return;
    const ann = annotations.pop();
    redoStack.push(ann);

    if (ann.type === 'blur') {
        baseCtx.putImageData(ann.originalData, ann.x, ann.y);
    }

    annotCtx.clearRect(0, 0, annotCanvas.width, annotCanvas.height);
    renderAnnotations();
    updateUndoRedoButtons();
}

function redo() {
    if (redoStack.length === 0) return;
    const ann = redoStack.pop();
    annotations.push(ann);

    if (ann.type === 'blur') {
        applyBlur(ann.x, ann.y, ann.w, ann.h);
    }

    annotCtx.clearRect(0, 0, annotCanvas.width, annotCanvas.height);
    renderAnnotations();
    updateUndoRedoButtons();
}

function updateUndoRedoButtons() {
    document.getElementById('undoBtn').disabled = annotations.length === 0;
    document.getElementById('redoBtn').disabled = redoStack.length === 0;
}

function toggleHistory(show) {
    const sidebar = document.getElementById('historySidebar');
    if (show) {
        sidebar.classList.remove('hidden');
        loadHistory();
    } else {
        sidebar.classList.add('hidden');
    }
}

async function loadHistory() {
    chrome.runtime.sendMessage({action: 'get_history'}, (history) => {
        const list = document.getElementById('historyList');
        list.innerHTML = '';
        if (!history || history.length === 0) {
            const empty = document.createElement('p');
            empty.style.padding = '1rem';
            empty.style.color = '#6b7280';
            empty.textContent = 'No history yet.';
            list.appendChild(empty);
            return;
        }

        history.forEach(item => {
            const el = document.createElement('div');
            el.className = 'history-item';

            const titleEl = document.createElement('div');
            titleEl.className = 'title';
            titleEl.textContent = item.title || 'Untitled';

            const metaEl = document.createElement('div');
            metaEl.className = 'meta';
            metaEl.textContent = new Date(item.timestamp).toLocaleString();

            const actionsEl = document.createElement('div');
            actionsEl.style.display = 'flex';
            actionsEl.style.justifyContent = 'space-between';
            actionsEl.style.alignItems = 'center';

            const deleteBtn = document.createElement('button');
            deleteBtn.textContent = '🗑️';
            deleteBtn.style.cssText = 'background:none;border:none;cursor:pointer;padding:2px;';
            deleteBtn.onclick = (e) => {
                e.stopPropagation();
                if (confirm('Delete this capture?')) {
                    chrome.runtime.sendMessage({action: 'delete_capture', id: item.id}, () => loadHistory());
                }
            };

            el.appendChild(titleEl);
            actionsEl.appendChild(metaEl);
            actionsEl.appendChild(deleteBtn);
            el.appendChild(actionsEl);

            el.onclick = () => {
                window.location.href = `?id=${item.id}`;
            };
            list.appendChild(el);
        });
    });
}

function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = baseCanvas.width;
    finalCanvas.height = baseCanvas.height;
    const fCtx = finalCanvas.getContext('2d');
    fCtx.drawImage(baseCanvas, 0, 0);
    fCtx.drawImage(annotCanvas, 0, 0);
    return finalCanvas;
}

function getFilename(ext) {
    const format = document.getElementById('filenameInput').value || 'screenshot_{title}';
    const now = new Date();
    const date = now.toISOString().split('T')[0];
    const time = now.toLocaleTimeString().replace(/:/g, '-');
    const title = (currentData.title || 'capture').replace(/[<>:"/\\|?*]/g, '');
    const url = (currentData.url || 'local').replace(/[<>:"/\\|?*]/g, '');

    let filename = format
        .replace(/{title}/g, title)
        .replace(/{url}/g, url)
        .replace(/{date}/g, date)
        .replace(/{time}/g, time);

    if (!filename.endsWith('.' + ext)) {
        filename += '.' + ext;
    }
    return filename;
}

document.getElementById('downloadPng').addEventListener('click', (e) => {
    e.preventDefault();
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = canvas.toDataURL('image/png');
    link.click();
});

document.getElementById('downloadJpg').addEventListener('click', (e) => {
    e.preventDefault();
    if (!isPremium) { extpay.openPaymentPage(); return; }
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('jpg');
    link.href = canvas.toDataURL('image/jpeg', 0.9);
    link.click();
});

document.getElementById('downloadWebp').addEventListener('click', (e) => {
    e.preventDefault();
    if (!isPremium) { extpay.openPaymentPage(); return; }
    const canvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('webp');
    link.href = canvas.toDataURL('image/webp', 0.9);
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async (e) => {
    e.preventDefault();
    if (!isPremium) { extpay.openPaymentPage(); return; }

    const { jsPDF } = window.jspdf;
    const canvas = getStitchedCanvas();
    const imgData = canvas.toDataURL('image/jpeg', 0.8);

    const imgWidth = 210; // A4 width in mm
    const pageHeight = 297;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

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
});

document.getElementById('historyBtn').addEventListener('click', () => toggleHistory(true));
document.getElementById('closeHistory').addEventListener('click', () => toggleHistory(false));
document.getElementById('goPremium').addEventListener('click', () => extpay.openPaymentPage());

init();
