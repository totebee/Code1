const extpay = ExtPay('kit');
let userPaid = false;
let pageData = null;

const canvas = document.getElementById('resultCanvas');
const ctx = canvas.getContext('2d');
const annCanvas = document.getElementById('annotationCanvas');
const annCtx = annCanvas.getContext('2d');

let currentTool = null;
let annotations = [];
let redoStack = [];
let isDrawing = false;
let startX, startY;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('toolbar').classList.remove('hidden');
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

    chrome.runtime.sendMessage({action: 'get_captures'}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>No screenshot data found. Please try again.</p>';
            return;
        }

        pageData = response;
        const {captures, totalWidth, totalHeight, devicePixelRatio} = response;

        canvas.width = totalWidth * devicePixelRatio;
        canvas.height = totalHeight * devicePixelRatio;
        annCanvas.width = canvas.width;
        annCanvas.height = canvas.height;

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

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');

        setupAnnotationCanvas();
    });
}

function setupAnnotationCanvas() {
    annCanvas.style.width = canvas.offsetWidth + 'px';
    annCanvas.style.height = canvas.offsetHeight + 'px';

    annCanvas.addEventListener('mousedown', startAnnotating);
    annCanvas.addEventListener('mousemove', drawAnnotation);
    annCanvas.addEventListener('mouseup', stopAnnotating);
}

function startAnnotating(e) {
    if (!currentTool) return;
    isDrawing = true;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;
}

function drawAnnotation(e) {
    if (!isDrawing || !currentTool) return;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    const curX = (e.clientX - rect.left) * scaleX;
    const curY = (e.clientY - rect.top) * scaleY;

    annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
    renderAnnotations();

    annCtx.strokeStyle = '#ff0000';
    annCtx.lineWidth = 5;
    annCtx.fillStyle = 'rgba(255, 0, 0, 0.2)';

    if (currentTool === 'rect') {
        annCtx.strokeRect(startX, startY, curX - startX, curY - startY);
    } else if (currentTool === 'circle') {
        const radius = Math.sqrt(Math.pow(curX - startX, 2) + Math.pow(curY - startY, 2));
        annCtx.beginPath();
        annCtx.arc(startX, startY, radius, 0, 2 * Math.PI);
        annCtx.stroke();
    } else if (currentTool === 'arrow') {
        drawArrow(annCtx, startX, startY, curX, curY);
    } else if (currentTool === 'blur') {
        annCtx.setLineDash([5, 5]);
        annCtx.strokeRect(startX, startY, curX - startX, curY - startY);
        annCtx.setLineDash([]);
    }
}

function stopAnnotating(e) {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    const curX = (e.clientX - rect.left) * scaleX;
    const curY = (e.clientY - rect.top) * scaleY;

    const annotation = {
        tool: currentTool,
        x1: startX,
        y1: startY,
        x2: curX,
        y2: curY
    };

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotation.text = text;
            annotations.push(annotation);
            redoStack = [];
        }
    } else if (currentTool === 'blur') {
        // Apply blur to the actual canvas for better performance/look
        applyBlur(startX, startY, curX - startX, curY - startY);
        annotation.imageData = ctx.getImageData(Math.min(startX, curX), Math.min(startY, curY), Math.abs(curX - startX), Math.abs(curY - startY));
        annotations.push(annotation);
        redoStack = [];
    } else if (currentTool) {
        annotations.push(annotation);
        redoStack = [];
    }

    annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
    renderAnnotations();
}

function renderAnnotations() {
    annotations.forEach(ann => {
        annCtx.strokeStyle = '#ff0000';
        annCtx.lineWidth = 5;
        annCtx.fillStyle = 'rgba(255, 0, 0, 0.2)';

        if (ann.tool === 'rect') {
            annCtx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
        } else if (ann.tool === 'circle') {
            const radius = Math.sqrt(Math.pow(ann.x2 - ann.x1, 2) + Math.pow(ann.y2 - ann.y1, 2));
            annCtx.beginPath();
            annCtx.arc(ann.x1, ann.y1, radius, 0, 2 * Math.PI);
            annCtx.stroke();
        } else if (ann.tool === 'arrow') {
            drawArrow(annCtx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.tool === 'text') {
            annCtx.font = '30px Arial';
            annCtx.fillStyle = '#ff0000';
            annCtx.fillText(ann.text, ann.x1, ann.y1);
        }
    });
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
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = Math.abs(w);
    tempCanvas.height = Math.abs(h);
    const tempCtx = tempCanvas.getContext('2d');

    const startX = Math.min(x, x + w);
    const startY = Math.min(y, y + h);
    const width = Math.abs(w);
    const height = Math.abs(h);

    tempCtx.drawImage(canvas, startX, startY, width, height, 0, 0, width, height);

    ctx.save();
    ctx.filter = 'blur(10px)';
    ctx.drawImage(tempCanvas, startX, startY, width, height);
    ctx.restore();
}

// Tool Selection
document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (!userPaid && btn.id !== 'undoBtn' && btn.id !== 'redoBtn') {
            extpay.openPaymentPage();
            return;
        }

        if (btn.id === 'undoBtn') {
            if (annotations.length > 0) {
                const ann = annotations.pop();
                if (ann.tool === 'blur') {
                    // This is tricky because we blurred the base canvas.
                    // For a real undo of blur, we'd need to store the original image data.
                    // Let's re-render the whole thing for simplicity in this demo,
                    // OR store the original pixels.
                    restoreOriginalPixels(ann);
                }
                redoStack.push(ann);
                annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
                renderAnnotations();
            }
            return;
        }
        if (btn.id === 'redoBtn') {
            if (redoStack.length > 0) {
                const ann = redoStack.pop();
                if (ann.tool === 'blur') {
                    applyBlur(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
                }
                annotations.push(ann);
                annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
                renderAnnotations();
            }
            return;
        }

        if (btn.id === 'cropBtn') {
            isCropping = true;
            document.getElementById('cropOverlay').classList.remove('hidden');
            return;
        }

        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        if (currentTool === btn.id.replace('tool', '').toLowerCase()) {
            currentTool = null;
            document.getElementById('canvasContainer').classList.remove('annotating');
        } else {
            currentTool = btn.id.replace('tool', '').toLowerCase();
            btn.classList.add('active');
            document.getElementById('canvasContainer').classList.add('annotating');
        }
    });
});

function restoreOriginalPixels(ann) {
    // In a real implementation, you'd have the pixels from before the blur
    // For now, let's assume we captured it during stopAnnotating
    if (ann.imageData) {
        ctx.putImageData(ann.imageData, Math.min(ann.x1, ann.x2), Math.min(ann.y1, ann.y2));
    }
}

// Export and Filename logic
function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let name = `screenshot_${new Date().getTime()}`;

    if (userPaid && input.value) {
        name = input.value;
        const now = new Date();
        name = name.replace('{title}', pageData.title || 'capture')
                   .replace('{url}', (pageData.url || 'url').replace(/https?:\/\//, '').split('/')[0])
                   .replace('{date}', now.toISOString().split('T')[0])
                   .replace('{time}', now.toLocaleTimeString().replace(/:/g, '-'));
    }

    return name.endsWith('.' + extension) ? name : name + '.' + extension;
}

function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = canvas.width;
    finalCanvas.height = canvas.height;
    const finalCtx = finalCanvas.getContext('2d');

    finalCtx.drawImage(canvas, 0, 0);

    // We need to render annotations to the final canvas
    // But renderAnnotations uses annCtx. We should make it generic.
    renderAnnotationsTo(finalCtx);

    return finalCanvas;
}

function renderAnnotationsTo(context) {
    annotations.forEach(ann => {
        context.strokeStyle = '#ff0000';
        context.lineWidth = 5;
        context.fillStyle = 'rgba(255, 0, 0, 0.2)';

        if (ann.tool === 'rect') {
            context.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
        } else if (ann.tool === 'circle') {
            const radius = Math.sqrt(Math.pow(ann.x2 - ann.x1, 2) + Math.pow(ann.y2 - ann.y1, 2));
            context.beginPath();
            context.arc(ann.x1, ann.y1, radius, 0, 2 * Math.PI);
            context.stroke();
        } else if (ann.tool === 'arrow') {
            drawArrow(context, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.tool === 'text') {
            context.font = '30px Arial';
            context.fillStyle = '#ff0000';
            context.fillText(ann.text, ann.x1, ann.y1);
        }
    });
}

document.getElementById('downloadPng').addEventListener('click', () => {
    const stitched = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = stitched.toDataURL('image/png');
    link.click();
});

document.getElementById('downloadJpg').addEventListener('click', () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    const stitched = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('jpg');
    link.href = stitched.toDataURL('image/jpeg', 0.9);
    link.click();
});

document.getElementById('downloadWebp').addEventListener('click', () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    const stitched = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('webp');
    link.href = stitched.toDataURL('image/webp', 0.9);
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const stitched = getStitchedCanvas();

    const pdf = new jsPDF('p', 'px', [stitched.width, Math.min(stitched.height, 1500)]);
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    let heightLeft = stitched.height;
    let position = 0;
    let page = 1;

    while (heightLeft > 0) {
        if (page > 1) pdf.addPage();
        pdf.addImage(stitched, 'JPEG', 0, -position, stitched.width, stitched.height);
        heightLeft -= pageHeight;
        position += pageHeight;
        page++;
    }

    pdf.save(getFilename('pdf'));
});

// Crop Logic
let isCropping = false;
document.getElementById('confirmCrop').addEventListener('click', () => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const cropX = (Math.min(startX, endX) - rect.left) * scaleX;
    const cropY = (Math.min(startY, endY) - rect.top) * scaleY;
    const cropW = Math.abs(endX - startX) * scaleX;
    const cropH = Math.abs(endY - startY) * scaleY;

    // To keep it simple, we crop the base canvas.
    const newCanvas = document.createElement('canvas');
    newCanvas.width = cropW;
    newCanvas.height = cropH;
    newCanvas.getContext('2d').drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    canvas.width = cropW;
    canvas.height = cropH;
    ctx.drawImage(newCanvas, 0, 0);

    annCanvas.width = cropW;
    annCanvas.height = cropH;
    annCanvas.style.width = canvas.offsetWidth + 'px';
    annCanvas.style.height = canvas.offsetHeight + 'px';

    // Shift annotations (or clear them)
    annotations = [];
    annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);

    cancelCrop();
});

document.getElementById('cancelCrop').addEventListener('click', cancelCrop);

function cancelCrop() {
    isCropping = false;
    document.getElementById('cropOverlay').classList.add('hidden');
}

const cropOverlay = document.getElementById('cropOverlay');
const cropArea = document.getElementById('cropArea');
let endX, endY;

cropOverlay.addEventListener('mousedown', (e) => {
    startX = e.clientX;
    startY = e.clientY;
    cropArea.style.left = startX + 'px';
    cropArea.style.top = startY + 'px';
    cropArea.style.width = '0px';
    cropArea.style.height = '0px';
    cropArea.classList.remove('hidden');
});

cropOverlay.addEventListener('mousemove', (e) => {
    if (e.buttons !== 1) return;
    endX = e.clientX;
    endY = e.clientY;
    cropArea.style.width = Math.abs(endX - startX) + 'px';
    cropArea.style.height = Math.abs(endY - startY) + 'px';
    cropArea.style.left = Math.min(startX, endX) + 'px';
    cropArea.style.top = Math.min(startY, endY) + 'px';
});

init();
