const extpay = ExtPay('kit');
let userPaid = false;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('.premium-btn').forEach(btn => {
                btn.textContent = btn.textContent.replace('(PRO)', '').trim();
                btn.classList.add('paid');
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

let pageData = null;

async function init() {
    await checkUser();

    chrome.runtime.sendMessage({action: 'get_captures'}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>No screenshot data found. Please try again.</p>';
            return;
        }

        pageData = response;
        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = response;
        const canvas = document.getElementById('resultCanvas');
        const ctx = canvas.getContext('2d');

        if (crop) {
            canvas.width = crop.width;
            canvas.height = crop.height;

            const fullCanvas = document.createElement('canvas');
            fullCanvas.width = captures[0].width || (totalWidth * devicePixelRatio); // Fallback
            fullCanvas.height = captures[0].height || (totalHeight * devicePixelRatio);

            const img = new Image();
            await new Promise(r => {
                img.onload = r;
                img.src = captures[0].dataUrl;
            });

            ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
        } else {
            canvas.width = totalWidth * devicePixelRatio;
            canvas.height = totalHeight * devicePixelRatio;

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
        }

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');
        if (userPaid) {
            document.getElementById('toolbar').classList.remove('hidden');
        }

        setupAnnotationCanvas();
    });
}

let currentTool = 'select';
let annotations = [];
let redoStack = [];
let isDrawing = false;
let startPos = {x: 0, y: 0};

function setupAnnotationCanvas() {
    const mainCanvas = document.getElementById('resultCanvas');
    const annCanvas = document.getElementById('annotationCanvas');
    const ctx = annCanvas.getContext('2d');

    annCanvas.width = mainCanvas.width;
    annCanvas.height = mainCanvas.height;
    annCanvas.style.width = mainCanvas.offsetWidth + 'px';
    annCanvas.style.height = mainCanvas.offsetHeight + 'px';

    renderAnnotations();

    annCanvas.addEventListener('mousedown', startAnnotating);
    window.addEventListener('mousemove', drawAnnotation);
    window.addEventListener('mouseup', stopAnnotating);
}

function startAnnotating(e) {
    if (currentTool === 'select' || !userPaid) return;
    isDrawing = true;
    const rect = e.target.getBoundingClientRect();
    const scaleX = e.target.width / rect.width;
    const scaleY = e.target.height / rect.height;
    startPos = {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };
}

function drawAnnotation(e) {
    if (!isDrawing) return;
    const annCanvas = document.getElementById('annotationCanvas');
    const ctx = annCanvas.getContext('2d');
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    const currentPos = {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };

    renderAnnotations(); // Draw previous ones

    ctx.strokeStyle = document.getElementById('colorPicker').value;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 5;

    if (currentTool === 'rect') {
        ctx.strokeRect(startPos.x, startPos.y, currentPos.x - startPos.x, currentPos.y - startPos.y);
    } else if (currentTool === 'arrow') {
        drawArrow(ctx, startPos.x, startPos.y, currentPos.x, currentPos.y);
    } else if (currentTool === 'blur') {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillRect(startPos.x, startPos.y, currentPos.x - startPos.x, currentPos.y - startPos.y);
    }
}

function stopAnnotating(e) {
    if (!isDrawing) return;
    isDrawing = false;

    const annCanvas = document.getElementById('annotationCanvas');
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;
    const endPos = {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
    };

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            annotations.push({
                type: 'text',
                x: endPos.x,
                y: endPos.y,
                text: text,
                color: document.getElementById('colorPicker').value
            });
        }
    } else if (currentTool === 'rect') {
        annotations.push({
            type: 'rect',
            x: startPos.x,
            y: startPos.y,
            w: endPos.x - startPos.x,
            h: endPos.y - startPos.y,
            color: document.getElementById('colorPicker').value
        });
    } else if (currentTool === 'arrow') {
        annotations.push({
            type: 'arrow',
            x1: startPos.x,
            y1: startPos.y,
            x2: endPos.x,
            y2: endPos.y,
            color: document.getElementById('colorPicker').value
        });
    } else if (currentTool === 'blur') {
        const mainCanvas = document.getElementById('resultCanvas');
        const mainCtx = mainCanvas.getContext('2d', {willReadFrequently: true});
        const x = Math.min(startPos.x, endPos.x);
        const y = Math.min(startPos.y, endPos.y);
        const w = Math.abs(endPos.x - startPos.x);
        const h = Math.abs(endPos.y - startPos.y);

        if (w > 0 && h > 0) {
            const imageData = mainCtx.getImageData(x, y, w, h);
            blurImageData(imageData);
            annotations.push({
                type: 'blur',
                x: x,
                y: y,
                blurData: imageData
            });
        }
    }

    redoStack = [];
    renderAnnotations();
}

function renderAnnotations() {
    const annCanvas = document.getElementById('annotationCanvas');
    const ctx = annCanvas.getContext('2d');
    ctx.clearRect(0, 0, annCanvas.width, annCanvas.height);

    annotations.forEach(ann => {
        ctx.strokeStyle = ann.color;
        ctx.fillStyle = ann.color;
        ctx.lineWidth = 5;
        if (ann.type === 'rect') {
            ctx.strokeRect(ann.x, ann.y, ann.w, ann.h);
        } else if (ann.type === 'arrow') {
            drawArrow(ctx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.type === 'text') {
            ctx.font = '30px Arial';
            ctx.fillText(ann.text, ann.x, ann.y);
        } else if (ann.type === 'blur') {
            ctx.putImageData(ann.blurData, ann.x, ann.y);
        }
    });
}

function blurImageData(imageData) {
    const data = imageData.data;
    const width = imageData.width;
    const height = imageData.height;
    const size = 10;

    for (let y = 0; y < height; y += size) {
        for (let x = 0; x < width; x += size) {
            let r = 0, g = 0, b = 0, a = 0, count = 0;
            for (let sy = y; sy < Math.min(y + size, height); sy++) {
                for (let sx = x; sx < Math.min(x + size, width); sx++) {
                    const i = (sy * width + sx) * 4;
                    r += data[i];
                    g += data[i+1];
                    b += data[i+2];
                    a += data[i+3];
                    count++;
                }
            }
            r /= count; g /= count; b /= count; a /= count;
            for (let sy = y; sy < Math.min(y + size, height); sy++) {
                for (let sx = x; sx < Math.min(x + size, width); sx++) {
                    const i = (sy * width + sx) * 4;
                    data[i] = r;
                    data[i+1] = g;
                    data[i+2] = b;
                    data[i+3] = a;
                }
            }
        }
    }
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

document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (btn.id === 'undoBtn' || btn.id === 'redoBtn') return;
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = btn.dataset.tool;
    });
});

document.getElementById('undoBtn').addEventListener('click', () => {
    if (annotations.length > 0) {
        redoStack.push(annotations.pop());
        renderAnnotations();
    }
});

document.getElementById('redoBtn').addEventListener('click', () => {
    if (redoStack.length > 0) {
        annotations.push(redoStack.pop());
        renderAnnotations();
    }
});

async function getStitchedCanvas() {
    const mainCanvas = document.getElementById('resultCanvas');
    const annCanvas = document.getElementById('annotationCanvas');
    const stitchedCanvas = document.createElement('canvas');
    stitchedCanvas.width = mainCanvas.width;
    stitchedCanvas.height = mainCanvas.height;
    const ctx = stitchedCanvas.getContext('2d');

    // 1. Draw main image
    ctx.drawImage(mainCanvas, 0, 0);

    // 2. Apply blur annotations directly to main content for better blending
    annotations.forEach(ann => {
        if (ann.type === 'blur') {
            ctx.putImageData(ann.blurData, ann.x, ann.y);
        }
    });

    // 3. Draw other annotations
    annotations.forEach(ann => {
        ctx.strokeStyle = ann.color;
        ctx.fillStyle = ann.color;
        ctx.lineWidth = 5;
        if (ann.type === 'rect') {
            ctx.strokeRect(ann.x, ann.y, ann.w, ann.h);
        } else if (ann.type === 'arrow') {
            drawArrow(ctx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.type === 'text') {
            ctx.font = '30px Arial';
            ctx.fillText(ann.text, ann.x, ann.y);
        }
    });

    return stitchedCanvas;
}

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let name = input.value;

    if (userPaid && name) {
        if (pageData) {
            const date = new Date();
            const dateStr = `${date.getFullYear()}-${(date.getMonth()+1).toString().padStart(2, '0')}-${date.getDate().toString().padStart(2, '0')}`;

            name = name.replace(/{title}/g, pageData.title || 'capture')
                       .replace(/{url}/g, (pageData.url || 'url').replace(/https?:\/\//, '').replace(/\//g, '_'))
                       .replace(/{date}/g, dateStr);
        }
        return name.endsWith('.' + extension) ? name : name + '.' + extension;
    }
    return `screenshot_${new Date().getTime()}.${extension}`;
}

document.getElementById('downloadPng').addEventListener('click', async () => {
    const canvas = await getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = canvas.toDataURL('image/png');
    link.click();
});

document.getElementById('downloadJpg').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    const canvas = await getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('jpg');
    link.href = canvas.toDataURL('image/jpeg', 0.9);
    link.click();
});

document.getElementById('downloadWebp').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    const canvas = await getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('webp');
    link.href = canvas.toDataURL('image/webp', 0.9);
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const canvas = await getStitchedCanvas();

    const imgWidth = 210; // A4
    const pageHeight = 295; // A bit less than 297 to avoid overflow
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    const doc = new jsPDF('p', 'mm', 'a4');

    if (imgHeight <= pageHeight) {
        const imgData = canvas.toDataURL('image/jpeg', 0.9);
        doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight);
    } else {
        // Multi-page splitting
        let heightLeft = canvas.height;
        let yOffset = 0;
        const sliceHeight = (pageHeight * canvas.width) / imgWidth;

        while (heightLeft > 0) {
            const currentSliceHeight = Math.min(heightLeft, sliceHeight);
            const sliceCanvas = document.createElement('canvas');
            sliceCanvas.width = canvas.width;
            sliceCanvas.height = currentSliceHeight;
            const sliceCtx = sliceCanvas.getContext('2d');

            sliceCtx.drawImage(canvas, 0, yOffset, canvas.width, currentSliceHeight, 0, 0, canvas.width, currentSliceHeight);

            const imgData = sliceCanvas.toDataURL('image/jpeg', 0.9);
            const displayHeight = (currentSliceHeight * imgWidth) / canvas.width;

            doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, displayHeight);

            heightLeft -= currentSliceHeight;
            yOffset += currentSliceHeight;

            if (heightLeft > 0) {
                doc.addPage();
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

init();
