const extpay = ExtPay('kit');
let userPaid = false;
let annotations = [];
let redoStack = [];
let currentTool = null;
let isDrawing = false;
let startX_anno, startY_anno;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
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

        window.captureData = response;
        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = response;
        const canvas = document.getElementById('resultCanvas');
        const ctx = canvas.getContext('2d');

        canvas.width = totalWidth * devicePixelRatio;
        canvas.height = totalHeight * devicePixelRatio;

        const loadPromises = captures.map(capture => {
            return new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    ctx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        });

        await Promise.all(loadPromises);

        if (crop) {
            const cropX = crop.x * devicePixelRatio;
            const cropY = crop.y * devicePixelRatio;
            const cropW = crop.width * devicePixelRatio;
            const cropH = crop.height * devicePixelRatio;

            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = cropW;
            tempCanvas.height = cropH;
            const tempCtx = tempCanvas.getContext('2d');
            tempCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

            canvas.width = cropW;
            canvas.height = cropH;
            ctx.drawImage(tempCanvas, 0, 0);
        }

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');
        setupAnnotationCanvas();
    });
}

function setupAnnotationCanvas() {
    const mainCanvas = document.getElementById('resultCanvas');
    const annoCanvas = document.getElementById('annotationCanvas');
    annoCanvas.width = mainCanvas.width;
    annoCanvas.height = mainCanvas.height;
    annoCanvas.style.width = mainCanvas.clientWidth + 'px';
    annoCanvas.style.height = mainCanvas.clientHeight + 'px';

    const ctx = annoCanvas.getContext('2d');

    annoCanvas.addEventListener('mousedown', (e) => {
        if (!currentTool || !userPaid) return;
        isDrawing = true;
        const rect = annoCanvas.getBoundingClientRect();
        const scaleX = annoCanvas.width / rect.width;
        const scaleY = annoCanvas.height / rect.height;
        startX_anno = (e.clientX - rect.left) * scaleX;
        startY_anno = (e.clientY - rect.top) * scaleY;
    });

    annoCanvas.addEventListener('mousemove', (e) => {
        if (!isDrawing) return;
        const rect = annoCanvas.getBoundingClientRect();
        const scaleX = annoCanvas.width / rect.width;
        const scaleY = annoCanvas.height / rect.height;
        const currentX = (e.clientX - rect.left) * scaleX;
        const currentY = (e.clientY - rect.top) * scaleY;

        renderAnnotations();
        drawPreview(ctx, currentX, currentY);
    });

    annoCanvas.addEventListener('mouseup', (e) => {
        if (!isDrawing) return;
        isDrawing = false;
        const rect = annoCanvas.getBoundingClientRect();
        const scaleX = annoCanvas.width / rect.width;
        const scaleY = annoCanvas.height / rect.height;
        const endX_anno = (e.clientX - rect.left) * scaleX;
        const endY_anno = (e.clientY - rect.top) * scaleY;

        if (currentTool === 'text') {
            const text = prompt('Enter text:');
            if (text) {
                addAnnotation({tool: 'text', x: startX_anno, y: startY_anno, text: text});
            }
        } else if (Math.abs(endX_anno - startX_anno) > 5 || Math.abs(endY_anno - startY_anno) > 5) {
            const anno = {
                tool: currentTool,
                x: startX_anno,
                y: startY_anno,
                ex: endX_anno,
                ey: endY_anno
            };
            if (currentTool === 'blur') {
                const mainCanvas = document.getElementById('resultCanvas');
                const mctx = mainCanvas.getContext('2d');
                const w = Math.abs(endX_anno - startX_anno);
                const h = Math.abs(endY_anno - startY_anno);
                const x = Math.min(startX_anno, endX_anno);
                const y = Math.min(startY_anno, endY_anno);
                anno.originalData = mctx.getImageData(x, y, w, h);
                applyBlur(x, y, w, h);
            }
            addAnnotation(anno);
        }
        renderAnnotations();
    });
}

function addAnnotation(anno) {
    annotations.push(anno);
    redoStack = [];
    renderAnnotations();
}

function renderAnnotations() {
    const annoCanvas = document.getElementById('annotationCanvas');
    const ctx = annoCanvas.getContext('2d');
    ctx.clearRect(0, 0, annoCanvas.width, annoCanvas.height);

    annotations.forEach(anno => drawAnno(ctx, anno));
}

function drawAnno(ctx, anno) {
    ctx.strokeStyle = '#ff0000';
    ctx.lineWidth = 5;
    ctx.fillStyle = '#ff0000';
    ctx.font = '30px Arial';

    if (anno.tool === 'rect') {
        ctx.strokeRect(anno.x, anno.y, anno.ex - anno.x, anno.ey - anno.y);
    } else if (anno.tool === 'arrow') {
        drawArrow(ctx, anno.x, anno.y, anno.ex, anno.ey);
    } else if (anno.tool === 'text') {
        ctx.fillText(anno.text, anno.x, anno.y);
    } else if (anno.tool === 'blur') {
        // Blur is applied directly to main canvas
    }
}

function drawPreview(ctx, cx, cy) {
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.5)';
    ctx.setLineDash([5, 5]);
    if (currentTool === 'rect') {
        ctx.strokeRect(startX_anno, startY_anno, cx - startX_anno, cy - startY_anno);
    } else if (currentTool === 'arrow') {
        drawArrow(ctx, startX_anno, startY_anno, cx, cy);
    }
    ctx.setLineDash([]);
}

function drawArrow(ctx, fromx, fromy, tox, toy) {
    const headlen = 15;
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
    const mainCanvas = document.getElementById('resultCanvas');
    const ctx = mainCanvas.getContext('2d', {willReadFrequently: true});

    // Normalize coordinates if needed (if user dragged backwards)
    if (w < 0) { x += w; w = Math.abs(w); }
    if (h < 0) { y += h; h = Math.abs(h); }

    // Simple pixelation as blur
    const pixelSize = 10;
    const imageData = ctx.getImageData(x, y, w, h);
    for (let i = 0; i < h; i += pixelSize) {
        for (let j = 0; j < w; j += pixelSize) {
            const r = imageData.data[((i * w) + j) * 4];
            const g = imageData.data[((i * w) + j) * 4 + 1];
            const b = imageData.data[((i * w) + j) * 4 + 2];

            for (let pi = 0; pi < pixelSize && i + pi < h; pi++) {
                for (let pj = 0; pj < pixelSize && j + pj < w; pj++) {
                    const idx = (((i + pi) * w) + (j + pj)) * 4;
                    imageData.data[idx] = r;
                    imageData.data[idx+1] = g;
                    imageData.data[idx+2] = b;
                }
            }
        }
    }
    ctx.putImageData(imageData, x, y);
}

document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (btn.id === 'undoBtn') {
            if (annotations.length > 0) {
                const anno = annotations.pop();
                if (anno.tool === 'blur') {
                    const mainCanvas = document.getElementById('resultCanvas');
                    const mctx = mainCanvas.getContext('2d');
                    mctx.putImageData(anno.originalData, Math.min(anno.x, anno.ex), Math.min(anno.y, anno.ey));
                }
                redoStack.push(anno);
                renderAnnotations();
            }
            return;
        }
        if (btn.id === 'redoBtn') {
            if (redoStack.length > 0) {
                const anno = redoStack.pop();
                if (anno.tool === 'blur') {
                    applyBlur(Math.min(anno.x, anno.ex), Math.min(anno.y, anno.ey), Math.abs(anno.ex - anno.x), Math.abs(anno.ey - anno.y));
                }
                annotations.push(anno);
                renderAnnotations();
            }
            return;
        }

        if (!userPaid) {
            extpay.openPaymentPage();
            return;
        }

        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        if (currentTool === btn.id.replace('Tool', '')) {
            currentTool = null;
            document.getElementById('annotationCanvas').classList.remove('active');
        } else {
            currentTool = btn.id.replace('Tool', '');
            btn.classList.add('active');
            document.getElementById('annotationCanvas').classList.add('active');
        }
    });
});

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let baseName = `screenshot_${new Date().getTime()}`;

    if (userPaid && input.value) {
        baseName = input.value;
    }

    // Support tags if premium
    if (userPaid && window.captureData) {
        const date = new Date();
        baseName = baseName
            .replace(/{title}/g, window.captureData.title || 'no-title')
            .replace(/{url}/g, (window.captureData.url || 'no-url').replace(/https?:\/\//, '').replace(/\//g, '-'))
            .replace(/{date}/g, date.toISOString().split('T')[0])
            .replace(/{time}/g, date.toTimeString().split(' ')[0].replace(/:/g, '-'));
    }

    return baseName.endsWith('.' + extension) ? baseName : baseName + '.' + extension;
}

document.getElementById('downloadPng').addEventListener('click', () => {
    const stitchedCanvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = stitchedCanvas.toDataURL('image/png');
    link.click();
});

document.getElementById('downloadJpg').addEventListener('click', () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    const stitchedCanvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('jpg');
    link.href = stitchedCanvas.toDataURL('image/jpeg', 0.9);
    link.click();
});

document.getElementById('downloadWebp').addEventListener('click', () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    const stitchedCanvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('webp');
    link.href = stitchedCanvas.toDataURL('image/webp', 0.9);
    link.click();
});

document.getElementById('showHistory').addEventListener('click', () => {
    renderHistory();
    document.getElementById('historySidebar').classList.remove('hidden');
});

document.getElementById('toggleHistory').addEventListener('click', () => {
    document.getElementById('historySidebar').classList.add('hidden');
});

async function renderHistory() {
    chrome.storage.local.get(['captureHistory'], (result) => {
        const history = result.captureHistory || [];
        const container = document.getElementById('historyList');
        container.innerHTML = '';

        history.forEach(item => {
            const div = document.createElement('div');
            div.className = 'history-item';

            const title = document.createElement('h4');
            title.textContent = item.title || 'No Title';
            div.appendChild(title);

            const meta = document.createElement('p');
            meta.textContent = new Date(item.timestamp).toLocaleString();
            div.appendChild(meta);

            const actions = document.createElement('div');
            actions.className = 'item-actions';

            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'delete-btn';
            deleteBtn.textContent = 'Delete';
            deleteBtn.onclick = (e) => {
                e.stopPropagation();
                chrome.runtime.sendMessage({action: 'delete_capture', id: item.id}, () => {
                    renderHistory();
                });
            };
            actions.appendChild(deleteBtn);
            div.appendChild(actions);

            div.onclick = () => {
                window.location.href = `result.html?id=${item.id}`;
            };

            container.appendChild(div);
        });
    });
}

function getStitchedCanvas() {
    const mainCanvas = document.getElementById('resultCanvas');
    const annoCanvas = document.getElementById('annotationCanvas');
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = mainCanvas.width;
    tempCanvas.height = mainCanvas.height;
    const tctx = tempCanvas.getContext('2d');

    tctx.drawImage(mainCanvas, 0, 0);
    tctx.drawImage(annoCanvas, 0, 0);

    return tempCanvas;
}

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const canvas = getStitchedCanvas();
    const imgData = canvas.toDataURL('image/jpeg', 0.8);

    // Calculate PDF dimensions
    const imgWidth = 210; // A4 width in mm
    const pageHeight = 297; // A4 height in mm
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
