const extpay = ExtPay('kit');
let userPaid = false;
let currentTool = 'select';
let isDrawing = false;
let startX, startY;
let history = [];
let capturedData = null;

const resultCanvas = document.getElementById('resultCanvas');
const annotationCanvas = document.getElementById('annotationCanvas');
const ctx = resultCanvas.getContext('2d', {willReadFrequently: true});
const annCtx = annotationCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('annotationToolbar').classList.remove('hidden');
            document.querySelectorAll('.premium-item').forEach(el => el.classList.remove('premium-item'));
            document.querySelectorAll('.premium-input').forEach(el => {
                el.placeholder = "Filename";
                el.classList.remove('premium-input');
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

        capturedData = response;
        const {captures, totalWidth, totalHeight, devicePixelRatio, isAreaCapture} = response;

        resultCanvas.width = totalWidth * devicePixelRatio;
        resultCanvas.height = totalHeight * devicePixelRatio;

        for (const capture of captures) {
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    if (capture.crop) {
                        ctx.drawImage(img, capture.crop.x, capture.crop.y, capture.crop.width, capture.crop.height, 0, 0, capture.crop.width, capture.crop.height);
                    } else {
                        ctx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                    }
                    resolve();
                };
                img.src = capture.dataUrl;
            });
        }

        setupAnnotationCanvas();
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');
    });
}

function setupAnnotationCanvas() {
    annotationCanvas.width = resultCanvas.width;
    annotationCanvas.height = resultCanvas.height;
    annotationCanvas.style.width = resultCanvas.clientWidth + 'px';
    annotationCanvas.style.height = resultCanvas.clientHeight + 'px';
}

window.addEventListener('resize', () => {
    if (resultCanvas.clientWidth > 0) {
        annotationCanvas.style.width = resultCanvas.clientWidth + 'px';
        annotationCanvas.style.height = resultCanvas.clientHeight + 'px';
    }
});

// Annotation logic
const tools = document.querySelectorAll('.tool-btn');
tools.forEach(tool => {
    tool.addEventListener('click', () => {
        tools.forEach(t => t.classList.remove('active'));
        tool.classList.add('active');
        currentTool = tool.dataset.tool;
    });
});

annotationCanvas.addEventListener('mousedown', startAnnotating);
annotationCanvas.addEventListener('mousemove', drawAnnotation);
annotationCanvas.addEventListener('mouseup', stopAnnotating);
annotationCanvas.addEventListener('mouseout', stopAnnotating);

function getMousePos(e) {
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };
}

function startAnnotating(e) {
    if (currentTool === 'select' || !userPaid) return;
    isDrawing = true;
    const pos = getMousePos(e);
    startX = pos.x;
    startY = pos.y;

    // Save state for undo
    saveState();
}

function drawAnnotation(e) {
    if (!isDrawing) return;
    const pos = getMousePos(e);
    const currentX = pos.x;
    const currentY = pos.y;

    annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    annCtx.strokeStyle = document.getElementById('colorPicker').value;
    annCtx.fillStyle = document.getElementById('colorPicker').value;
    annCtx.lineWidth = 5;

    if (currentTool === 'pen') {
        // For pen, we actually draw on a temporary buffer or just use a path
        // Simple implementation: Pen draws directly to result context on mouse move for simplicity in this MVP
        // But for "undo" to work well with clearRect, we should handle it better.
        // Let's draw to result ctx and update state.
        ctx.strokeStyle = annCtx.strokeStyle;
        ctx.lineWidth = annCtx.lineWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(currentX, currentY);
        ctx.stroke();
        startX = currentX;
        startY = currentY;
    } else if (currentTool === 'rect') {
        annCtx.strokeRect(startX, startY, currentX - startX, currentY - startY);
    } else if (currentTool === 'arrow') {
        drawArrow(annCtx, startX, startY, currentX, currentY);
    } else if (currentTool === 'blur') {
        annCtx.fillStyle = 'rgba(100, 100, 100, 0.5)';
        annCtx.fillRect(startX, startY, currentX - startX, currentY - startY);
    }
}

function stopAnnotating(e) {
    if (!isDrawing) return;
    isDrawing = false;

    if (currentTool !== 'pen' && currentTool !== 'select') {
        const pos = getMousePos(e);
        // Commit annotation to main canvas
        ctx.strokeStyle = document.getElementById('colorPicker').value;
        ctx.fillStyle = document.getElementById('colorPicker').value;
        ctx.lineWidth = 5;

        if (currentTool === 'rect') {
            ctx.strokeRect(startX, startY, pos.x - startX, pos.y - startY);
        } else if (currentTool === 'arrow') {
            drawArrow(ctx, startX, startY, pos.x, pos.y);
        } else if (currentTool === 'blur') {
            applyBlur(startX, startY, pos.x - startX, pos.y - startY);
        } else if (currentTool === 'text') {
            const text = prompt("Enter text:");
            if (text) {
                ctx.font = '30px Arial';
                ctx.fillText(text, startX, startY);
            }
        }
        annCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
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

function applyBlur(x, y, w, h) {
    const imageData = ctx.getImageData(x, y, w, h);
    const data = imageData.data;
    // Simple pixelation as blur
    const size = 10;
    for (let i = 0; i < h; i += size) {
        for (let j = 0; j < w; j += size) {
            const r = data[(i * w + j) * 4];
            const g = data[(i * w + j) * 4 + 1];
            const b = data[(i * w + j) * 4 + 2];
            for (let dy = 0; dy < size && i + dy < h; dy++) {
                for (let dx = 0; dx < size && j + dx < w; dx++) {
                    const idx = ((i + dy) * w + (j + dx)) * 4;
                    data[idx] = r;
                    data[idx+1] = g;
                    data[idx+2] = b;
                }
            }
        }
    }
    ctx.putImageData(imageData, x, y);
}

function saveState() {
    history.push(ctx.getImageData(0, 0, resultCanvas.width, resultCanvas.height));
    if (history.length > 20) history.shift();
}

document.getElementById('undoBtn').addEventListener('click', () => {
    if (history.length > 0) {
        const state = history.pop();
        ctx.putImageData(state, 0, 0);
    }
});

document.getElementById('clearBtn').addEventListener('click', () => {
    if (confirm("Clear all annotations?")) {
        saveState();
        init(); // Re-draw base image
    }
});

// Export logic
function getFilename(extension) {
    let filename = document.getElementById('filenameInput').value || 'screenshot';
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0];

    if (userPaid && capturedData) {
        const title = capturedData.title || 'screenshot';
        const url = capturedData.url ? new URL(capturedData.url).hostname : 'page';
        filename = filename.replace('{date}', dateStr);
        filename = filename.replace('{title}', title);
        filename = filename.replace('{url}', url);
    }

    return filename.endsWith('.' + extension) ? filename : `${filename}.${extension}`;
}

function download(dataUrl, extension) {
    const link = document.createElement('a');
    link.download = getFilename(extension);
    link.href = dataUrl;
    link.click();
}

document.getElementById('downloadPng').addEventListener('click', () => {
    download(resultCanvas.toDataURL('image/png'), 'png');
});

document.getElementById('downloadJpg').addEventListener('click', () => {
    if (!userPaid) return extpay.openPaymentPage();
    download(resultCanvas.toDataURL('image/jpeg', 0.9), 'jpg');
});

document.getElementById('downloadWebp').addEventListener('click', () => {
    if (!userPaid) return extpay.openPaymentPage();
    download(resultCanvas.toDataURL('image/webp', 0.9), 'webp');
});

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) return extpay.openPaymentPage();

    const { jsPDF } = window.jspdf;
    const imgData = resultCanvas.toDataURL('image/jpeg', 0.8);
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = pdfWidth;
    const imgHeight = (resultCanvas.height * imgWidth) / resultCanvas.width;

    let heightLeft = imgHeight;
    let position = 0;

    pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
    heightLeft -= pdfHeight;

    while (heightLeft >= 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
        heightLeft -= pdfHeight;
    }
    pdf.save(getFilename('pdf'));
});

// Crop tool
let isCropping = false;
document.getElementById('cropBtn').addEventListener('click', () => {
    if (!userPaid) return extpay.openPaymentPage();
    isCropping = true;
    document.getElementById('cropOverlay').classList.remove('hidden');
});

const cropOverlay = document.getElementById('cropOverlay');
const cropArea = document.getElementById('cropArea');
let cStartX, cStartY;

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
    const width = Math.abs(e.clientX - cStartX);
    const height = Math.abs(e.clientY - cStartY);
    const left = Math.min(cStartX, e.clientX);
    const top = Math.min(cStartY, e.clientY);

    cropArea.style.width = width + 'px';
    cropArea.style.height = height + 'px';
    cropArea.style.left = left + 'px';
    cropArea.style.top = top + 'px';
});

document.getElementById('confirmCrop').addEventListener('click', () => {
    const rect = resultCanvas.getBoundingClientRect();
    const scaleX = resultCanvas.width / rect.width;
    const scaleY = resultCanvas.height / rect.height;

    const cropRect = cropArea.getBoundingClientRect();
    const x = (cropRect.left - rect.left) * scaleX;
    const y = (cropRect.top - rect.top) * scaleY;
    const w = cropRect.width * scaleX;
    const h = cropRect.height * scaleY;

    if (w > 5 && h > 5) {
        saveState();
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = w;
        tempCanvas.height = h;
        tempCanvas.getContext('2d').drawImage(resultCanvas, x, y, w, h, 0, 0, w, h);

        resultCanvas.width = w;
        resultCanvas.height = h;
        ctx.drawImage(tempCanvas, 0, 0);
        setupAnnotationCanvas();
    }
    cancelCrop();
});

document.getElementById('cancelCrop').addEventListener('click', cancelCrop);
function cancelCrop() {
    isCropping = false;
    document.getElementById('cropOverlay').classList.add('hidden');
}

document.getElementById('goPremium').addEventListener('click', () => extpay.openPaymentPage());

init();
