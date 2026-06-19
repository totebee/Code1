const extpay = ExtPay('kit');
let userPaid = false;
let pageData = {};
let annotations = [];
let redoStack = [];
let currentTool = null;
let isDrawing = false;
let startX, startY;
let tempAnnotation = null;

const resultCanvas = document.getElementById('resultCanvas');
const annotationCanvas = document.getElementById('annotationCanvas');
const rCtx = resultCanvas.getContext('2d', { willReadFrequently: true });
const aCtx = annotationCanvas.getContext('2d');

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.premium-btn').forEach(btn => {
                btn.textContent = btn.textContent.replace('(PRO)', '').trim();
                btn.classList.add('paid');
                btn.classList.remove('premium-btn');
                if (btn.title) btn.title = btn.title.replace('(PRO)', '').trim();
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

        pageData = response.pageData || {};
        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = response;

        if (crop) {
            resultCanvas.width = crop.width * devicePixelRatio;
            resultCanvas.height = crop.height * devicePixelRatio;

            const img = new Image();
            await new Promise(r => {
                img.onload = r;
                img.src = captures[0].dataUrl;
            });
            rCtx.drawImage(img, crop.x * devicePixelRatio, crop.y * devicePixelRatio, crop.width * devicePixelRatio, crop.height * devicePixelRatio, 0, 0, resultCanvas.width, resultCanvas.height);
        } else {
            resultCanvas.width = totalWidth * devicePixelRatio;
            resultCanvas.height = totalHeight * devicePixelRatio;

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
        }

        setupAnnotationCanvas();
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');
    });
}

function setupAnnotationCanvas() {
    annotationCanvas.width = resultCanvas.width;
    annotationCanvas.height = resultCanvas.height;
    annotationCanvas.style.width = resultCanvas.offsetWidth + 'px';
    annotationCanvas.style.height = resultCanvas.offsetHeight + 'px';
}

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let filename = input.value || 'screenshot_{date}_{time}';

    if (userPaid) {
        filename = filename.replace(/{title}/g, pageData.title || 'no_title');
        filename = filename.replace(/{url}/g, (pageData.url || 'no_url').replace(/https?:\/\//, '').replace(/\//g, '_'));
        filename = filename.replace(/{date}/g, new Date().toLocaleDateString().replace(/\//g, '-'));
        filename = filename.replace(/{time}/g, new Date().toLocaleTimeString().replace(/:/g, '-').replace(/\s/g, ''));
    } else {
        filename = `screenshot_${new Date().getTime()}`;
    }

    // Sanitize filename: remove illegal characters for Windows/macOS/Linux
    filename = filename.replace(/[<>:"/\\|?*]/g, '_');

    return filename.endsWith('.' + extension) ? filename : filename + '.' + extension;
}

async function getStitchedCanvas() {
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = resultCanvas.width;
    finalCanvas.height = resultCanvas.height;
    const fCtx = finalCanvas.getContext('2d');

    fCtx.drawImage(resultCanvas, 0, 0);

    // Draw annotations
    drawAnnotations(fCtx);

    return finalCanvas;
}

async function downloadAsImage(format) {
    if (format !== 'png' && !userPaid) {
        extpay.openPaymentPage();
        return;
    }
    const canvas = await getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename(format);
    link.href = canvas.toDataURL(`image/${format === 'jpg' ? 'jpeg' : format}`, 0.9);
    link.click();
}

document.getElementById('downloadPng').addEventListener('click', () => downloadAsImage('png'));
document.getElementById('downloadJpg').addEventListener('click', () => downloadAsImage('jpg'));
document.getElementById('downloadWebp').addEventListener('click', () => downloadAsImage('webp'));

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const canvas = await getStitchedCanvas();
    const imgData = canvas.toDataURL('image/jpeg', 0.95);

    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = pageWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = 0;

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

// Toolbar Logic
const toolButtons = document.querySelectorAll('.tool-btn');
toolButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        if (btn.id === 'undoBtn') {
            undo();
            return;
        }
        if (btn.id === 'redoBtn') {
            redo();
            return;
        }
        if (btn.classList.contains('premium-btn') && !userPaid) {
            extpay.openPaymentPage();
            return;
        }

        if (btn.id === 'cropBtn') {
            startCrop();
            return;
        }

        toolButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = btn.id.replace('Btn', '');
        annotationCanvas.classList.add('active');
    });
});

function undo() {
    if (annotations.length > 0) {
        redoStack.push(annotations.pop());
        redraw();
    }
}

function redo() {
    if (redoStack.length > 0) {
        annotations.push(redoStack.pop());
        redraw();
    }
}

function redraw() {
    aCtx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);
    drawAnnotations(aCtx);
}

function drawAnnotations(ctx) {
    annotations.forEach(anno => drawAnnotation(ctx, anno));
    if (tempAnnotation) drawAnnotation(ctx, tempAnnotation);
}

function drawAnnotation(ctx, anno) {
    ctx.strokeStyle = '#ff0000';
    ctx.fillStyle = '#ff0000';
    ctx.lineWidth = 5;

    switch (anno.type) {
        case 'rect':
            ctx.strokeRect(anno.x, anno.y, anno.w, anno.h);
            break;
        case 'arrow':
            drawArrow(ctx, anno.x, anno.y, anno.x + anno.w, anno.y + anno.h);
            break;
        case 'text':
            ctx.font = '24px Arial';
            ctx.fillText(anno.text, anno.x, anno.y);
            break;
        case 'blur':
            // Don't call blurArea here as it's destructive.
            // It's already been applied to rCtx if finalized.
            // For temporary preview, draw a dashed box.
            if (ctx === aCtx && tempAnnotation && tempAnnotation.type === 'blur') {
                ctx.setLineDash([5, 5]);
                ctx.strokeRect(anno.x, anno.y, anno.w, anno.h);
                ctx.setLineDash([]);
            }
            break;
    }
}

function drawArrow(ctx, fromx, fromy, tox, toy) {
    const headlen = 15;
    const angle = Math.atan2(toy - fromy, tox - fromx);
    ctx.beginPath();
    ctx.moveTo(fromx, fromy);
    ctx.lineTo(tox, toy);
    ctx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(tox, toy);
    ctx.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
}

function blurArea(anno) {
    // Normalize coordinates if width/height are negative
    let x = anno.x;
    let y = anno.y;
    let w = anno.w;
    let h = anno.h;
    if (w < 0) { x += w; w = Math.abs(w); }
    if (h < 0) { y += h; h = Math.abs(h); }

    const imageData = rCtx.getImageData(x, y, w, h);
    const data = imageData.data;
    const px = 10; // blur strength

    for (let y = 0; y < anno.h; y += px) {
        for (let x = 0; x < anno.w; x += px) {
            let r = 0, g = 0, b = 0, a = 0, count = 0;
            for (let dy = 0; dy < px && y + dy < anno.h; dy++) {
                for (let dx = 0; dx < px && x + dx < anno.w; dx++) {
                    const i = ((y + dy) * anno.w + (x + dx)) * 4;
                    r += data[i];
                    g += data[i + 1];
                    b += data[i + 2];
                    a += data[i + 3];
                    count++;
                }
            }
            r /= count; g /= count; b /= count; a /= count;
            for (let dy = 0; dy < px && y + dy < anno.h; dy++) {
                for (let dx = 0; dx < px && x + dx < anno.w; dx++) {
                    const i = ((y + dy) * anno.w + (x + dx)) * 4;
                    data[i] = r;
                    data[i + 1] = g;
                    data[i + 2] = b;
                    data[i + 3] = a;
                }
            }
        }
    }
    rCtx.putImageData(imageData, x, y);
}

// Interaction
annotationCanvas.addEventListener('mousedown', (e) => {
    if (!currentTool) return;
    isDrawing = true;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;
});

annotationCanvas.addEventListener('mousemove', (e) => {
    if (!isDrawing) return;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'text') return;

    tempAnnotation = {
        type: currentTool,
        x: startX,
        y: startY,
        w: x - startX,
        h: y - startY
    };
    redraw();
});

annotationCanvas.addEventListener('mouseup', async (e) => {
    if (!isDrawing) return;
    isDrawing = false;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotations.push({
                type: 'text',
                x: startX,
                y: startY,
                text: text
            });
        }
    } else if (currentTool === 'blur') {
        const anno = {
            type: 'blur',
            x: startX,
            y: startY,
            w: x - startX,
            h: y - startY
        };
        // Capture original pixels for undo
        let bx = anno.x, by = anno.y, bw = anno.w, bh = anno.h;
        if (bw < 0) { bx += bw; bw = Math.abs(bw); }
        if (bh < 0) { by += bh; bh = Math.abs(bh); }
        anno.originalData = rCtx.getImageData(bx, by, bw, bh);

        blurArea(anno);
        annotations.push(anno);
    } else {
        annotations.push({
            type: currentTool,
            x: startX,
            y: startY,
            w: x - startX,
            h: y - startY
        });
    }

    tempAnnotation = null;
    redoStack = [];
    redraw();
});

// Overriding undo to handle blur restoration
const originalUndo = undo;
undo = function() {
    if (annotations.length > 0) {
        const last = annotations[annotations.length - 1];
        if (last.type === 'blur') {
            let x = last.x, y = last.y, w = last.w, h = last.h;
            if (w < 0) { x += w; w = Math.abs(w); }
            if (h < 0) { y += h; h = Math.abs(h); }
            rCtx.putImageData(last.originalData, x, y);
        }
        redoStack.push(annotations.pop());
        redraw();
    }
};

const originalRedo = redo;
redo = function() {
    if (redoStack.length > 0) {
        const last = redoStack[redoStack.length - 1];
        if (last.type === 'blur') {
            blurArea(last);
        }
        annotations.push(redoStack.pop());
        redraw();
    }
};

// Crop Logic
function startCrop() {
    document.getElementById('cropOverlay').classList.remove('hidden');
}

document.getElementById('confirmCrop').addEventListener('click', () => {
    const rect = resultCanvas.getBoundingClientRect();
    const scaleX = resultCanvas.width / rect.width;
    const scaleY = resultCanvas.height / rect.height;

    const overlay = document.getElementById('cropArea');
    const oRect = overlay.getBoundingClientRect();

    const cropX = (oRect.left - rect.left) * scaleX;
    const cropY = (oRect.top - rect.top) * scaleY;
    const cropW = oRect.width * scaleX;
    const cropH = oRect.height * scaleY;

    // We need to crop BOTH canvases or merge them first.
    // For simplicity, let's merge annotations before crop, or just crop the base.
    // Recommended: Merge everything into base, then crop.

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = cropW;
    tempCanvas.height = cropH;
    const tCtx = tempCanvas.getContext('2d');

    // Draw base + annotations onto temp
    tCtx.drawImage(resultCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    // Draw annotations (adjusting coordinates)
    annotations.forEach(anno => {
        if (anno.type === 'blur') return; // already on base
        tCtx.save();
        tCtx.translate(-cropX, -cropY);
        drawAnnotation(tCtx, anno);
        tCtx.restore();
    });

    resultCanvas.width = cropW;
    resultCanvas.height = cropH;
    rCtx.drawImage(tempCanvas, 0, 0);

    annotations = []; // Cleared because they are merged
    redraw();
    cancelCrop();
});

document.getElementById('cancelCrop').addEventListener('click', cancelCrop);

function cancelCrop() {
    document.getElementById('cropOverlay').classList.add('hidden');
}

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'z') undo();
    if (e.ctrlKey && e.key === 'y') redo();
});

init();
