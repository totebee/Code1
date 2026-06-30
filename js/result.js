const extpay = ExtPay('kit');
let userPaid = false;
let currentCaptures = null;

// Canvas state
let canvas, ctx, annCanvas, annCtx;
let annotations = [];
let redoStack = [];
let currentTool = 'move';
let isDrawing = false;
let startX, startY;
let activeAnnotation = null;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.body.classList.add('paid');
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelectorAll('[title*="(PRO)"], [placeholder*="(PRO)"], button').forEach(el => {
                if (el.title) el.title = el.title.replace('(PRO)', '').trim();
                if (el.placeholder) el.placeholder = el.placeholder.replace('(PRO)', '').trim();
                if (el.textContent) {
                    const nodes = Array.from(el.childNodes);
                    nodes.forEach(node => {
                        if (node.nodeType === Node.TEXT_NODE) {
                            node.textContent = node.textContent.replace('(PRO)', '').trim();
                        }
                    });
                }
            });
            document.getElementById('mainToolbar').classList.remove('hidden');
        }
    } catch (e) {
        console.error('Error checking user status', e);
    }
}

async function init() {
    await checkUser();

    chrome.runtime.sendMessage({action: 'get_captures'}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '';
            const msg = document.createElement('p');
            msg.textContent = 'No screenshot data found. Please try again.';
            document.getElementById('loading').appendChild(msg);
            return;
        }

        currentCaptures = response;
        canvas = document.getElementById('resultCanvas');
        ctx = canvas.getContext('2d', { willReadFrequently: true });
        annCanvas = document.getElementById('annotationCanvas');
        annCtx = annCanvas.getContext('2d');

        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = response;

        let finalWidth = totalWidth * devicePixelRatio;
        let finalHeight = totalHeight * devicePixelRatio;

        canvas.width = finalWidth;
        canvas.height = finalHeight;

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

        if (crop) {
            const cropX = crop.x * devicePixelRatio;
            const cropY = crop.y * devicePixelRatio;
            const cropW = crop.width * devicePixelRatio;
            const cropH = crop.height * devicePixelRatio;

            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = cropW;
            tempCanvas.height = cropH;
            tempCanvas.getContext('2d').drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

            canvas.width = cropW;
            canvas.height = cropH;
            ctx.drawImage(tempCanvas, 0, 0);
        }

        setupAnnotationCanvas();

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');

        // Populate History (Simplified display)
        chrome.storage.local.get(['captureHistory'], (result) => {
            const history = result.captureHistory || [];
            if (history.length > 0) {
                const historyTitle = document.createElement('h3');
                historyTitle.textContent = "Recent Captures";
                historyTitle.style.marginTop = "2rem";
                document.querySelector('main').appendChild(historyTitle);

                const list = document.createElement('ul');
                list.style.listStyle = "none";
                list.style.padding = "0";
                history.forEach(item => {
                    const li = document.createElement('li');
                    li.style.margin = "0.5rem 0";
                    const a = document.createElement('a');
                    a.href = item.url;
                    a.textContent = item.title + " (" + new Date(item.timestamp).toLocaleDateString() + ")";
                    a.target = "_blank";
                    li.appendChild(a);
                    list.appendChild(li);
                });
                document.querySelector('main').appendChild(list);
            }
        });
    });
}

function setupAnnotationCanvas() {
    annCanvas.width = canvas.width;
    annCanvas.height = canvas.height;
    annCanvas.style.width = canvas.clientWidth + 'px';
    annCanvas.style.height = canvas.clientHeight + 'px';
    annCanvas.style.pointerEvents = 'auto';

    annCanvas.onmousedown = startAnnotation;
    annCanvas.onmousemove = drawAnnotation;
    window.onmouseup = endAnnotation;
}

function startAnnotation(e) {
    if (currentTool === 'move') return;
    isDrawing = true;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;

    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;

    activeAnnotation = {
        type: currentTool,
        x: startX,
        y: startY,
        w: 0,
        h: 0,
        color: '#ef4444',
        lineWidth: 4
    };
}

function drawAnnotation(e) {
    if (!isDrawing) return;
    const rect = annCanvas.getBoundingClientRect();
    const scaleX = annCanvas.width / rect.width;
    const scaleY = annCanvas.height / rect.height;

    const currX = (e.clientX - rect.left) * scaleX;
    const currY = (e.clientY - rect.top) * scaleY;

    activeAnnotation.w = currX - startX;
    activeAnnotation.h = currY - startY;

    renderAll();
}

function endAnnotation() {
    if (!isDrawing) return;
    isDrawing = false;

    if (activeAnnotation.type === 'text') {
        const text = prompt("Enter text:");
        if (text) {
            activeAnnotation.text = text;
            annotations.push(activeAnnotation);
            redoStack = [];
        }
    } else if (Math.abs(activeAnnotation.w) > 2 || Math.abs(activeAnnotation.h) > 2) {
        annotations.push(activeAnnotation);
        redoStack = [];
    }

    activeAnnotation = null;
    renderAll();
}

function renderAll() {
    annCtx.clearRect(0, 0, annCanvas.width, annCanvas.height);
    annotations.forEach(drawSingle);
    if (activeAnnotation) drawSingle(activeAnnotation);
}

function drawSingle(ann) {
    annCtx.strokeStyle = ann.color;
    annCtx.fillStyle = ann.color;
    annCtx.lineWidth = ann.lineWidth;
    annCtx.lineCap = 'round';

    if (ann.type === 'rect') {
        annCtx.strokeRect(ann.x, ann.y, ann.w, ann.h);
    } else if (ann.type === 'arrow') {
        const headlen = 15;
        const tox = ann.x + ann.w;
        const toy = ann.y + ann.h;
        const angle = Math.atan2(ann.h, ann.w);
        annCtx.beginPath(); annCtx.moveTo(ann.x, ann.y); annCtx.lineTo(tox, toy); annCtx.stroke();
        annCtx.beginPath(); annCtx.moveTo(tox, toy);
        annCtx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
        annCtx.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
        annCtx.closePath(); annCtx.fill();
    } else if (ann.type === 'text') {
        annCtx.font = '32px sans-serif';
        annCtx.fillText(ann.text || '', ann.x, ann.y);
    } else if (ann.type === 'blur') {
        annCtx.save();
        annCtx.fillStyle = 'rgba(255,255,255,0.3)';
        annCtx.fillRect(ann.x, ann.y, ann.w, ann.h);
        annCtx.setLineDash([5, 5]);
        annCtx.strokeRect(ann.x, ann.y, ann.w, ann.h);
        annCtx.restore();
    }
}

document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.onclick = () => {
        if (btn.id === 'undoBtn') {
            if (annotations.length) redoStack.push(annotations.pop());
            renderAll();
            return;
        }
        if (btn.id === 'redoBtn') {
            if (redoStack.length) annotations.push(redoStack.pop());
            renderAll();
            return;
        }
        if (btn.id === 'toolCrop') {
            startCrop();
            return;
        }
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = btn.id.replace('tool', '').toLowerCase();
    };
});

document.getElementById('downloadPng').onclick = () => {
    const finalCanvas = getStitchedCanvas();
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = finalCanvas.toDataURL('image/png');
    link.click();
};

document.getElementById('downloadPdf').onclick = async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const finalCanvas = getStitchedCanvas();
    const imgData = finalCanvas.toDataURL('image/jpeg', 0.9);

    const doc = new jsPDF('p', 'px', [finalCanvas.width, Math.min(finalCanvas.height, 1500)]);
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    let heightLeft = finalCanvas.height;
    let position = 0;
    let pageNum = 1;

    while (heightLeft > 0) {
        if (pageNum > 1) doc.addPage([finalCanvas.width, Math.min(heightLeft, 1500)]);
        doc.addImage(imgData, 'JPEG', 0, -position, finalCanvas.width, finalCanvas.height);
        const currentPageHeight = doc.internal.pageSize.getHeight();
        heightLeft -= currentPageHeight;
        position += currentPageHeight;
        pageNum++;
    }

    doc.save(getFilename('pdf'));
};

function getStitchedCanvas() {
    const stitched = document.createElement('canvas');
    stitched.width = canvas.width;
    stitched.height = canvas.height;
    const sCtx = stitched.getContext('2d');
    sCtx.drawImage(canvas, 0, 0);

    annotations.filter(a => a.type === 'blur').forEach(ann => {
        applyBlur(sCtx, ann.x, ann.y, ann.w, ann.h);
    });

    annotations.filter(a => a.type !== 'blur').forEach(ann => {
        sCtx.strokeStyle = ann.color;
        sCtx.fillStyle = ann.color;
        sCtx.lineWidth = ann.lineWidth;

        if (ann.type === 'rect') sCtx.strokeRect(ann.x, ann.y, ann.w, ann.h);
        else if (ann.type === 'arrow') {
            const headlen = 15;
            const tox = ann.x + ann.w;
            const toy = ann.y + ann.h;
            const angle = Math.atan2(ann.h, ann.w);
            sCtx.beginPath(); sCtx.moveTo(ann.x, ann.y); sCtx.lineTo(tox, toy); sCtx.stroke();
            sCtx.beginPath(); sCtx.moveTo(tox, toy);
            sCtx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
            sCtx.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
            sCtx.closePath(); sCtx.fill();
        }
        else if (ann.type === 'text') {
            sCtx.font = '32px sans-serif';
            sCtx.fillText(ann.text || '', ann.x, ann.y);
        }
    });

    return stitched;
}

function applyBlur(ctx, x, y, w, h) {
    const realX = w < 0 ? x + w : x;
    const realY = h < 0 ? y + h : y;
    const realW = Math.abs(w);
    const realH = Math.abs(h);

    const imageData = ctx.getImageData(realX, realY, realW, realH);
    const data = imageData.data;
    const width = imageData.width;
    const height = imageData.height;

    const size = 12;
    for (let i = 0; i < height; i += size) {
        for (let j = 0; j < width; j += size) {
            const idx = (i * width + j) * 4;
            const r = data[idx], g = data[idx+1], b = data[idx+2];
            for (let ki = 0; ki < size && i + ki < height; ki++) {
                for (let kj = 0; kj < size && j + kj < width; kj++) {
                    const kidx = ((i + ki) * width + (j + kj)) * 4;
                    data[kidx] = r; data[kidx+1] = g; data[kidx+2] = b;
                }
            }
        }
    }
    ctx.putImageData(imageData, realX, realY);
}

function getFilename(ext) {
    const inputEl = document.getElementById('filenameInput');
    let input = inputEl ? inputEl.value : "";
    if (!userPaid) return `kit_screenshot_${Date.now()}.${ext}`;

    if (!input) input = "kit_{title}_{date}";

    let name = input;
    const now = new Date();
    name = name.replace(/{title}/g, (currentCaptures.title || 'Screenshot').replace(/[/\\?%*:|"<>]/g, '-'))
               .replace(/{url}/g, (currentCaptures.url || 'Page').replace(/[/\\?%*:|"<>]/g, '-'))
               .replace(/{date}/g, now.toISOString().split('T')[0])
               .replace(/{time}/g, now.getHours() + '-' + now.getMinutes());

    return name.endsWith('.' + ext) ? name : name + '.' + ext;
}

function startCrop() {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }
    const cropOverlay = document.getElementById('cropOverlay');
    const cropArea = document.getElementById('cropArea');
    cropOverlay.classList.remove('hidden');
    cropOverlay.onmousedown = (e) => {
        const cropStartX = e.clientX;
        const cropStartY = e.clientY;
        cropArea.style.left = cropStartX + 'px';
        cropArea.style.top = cropStartY + 'px';
        cropArea.style.width = '0px';
        cropArea.style.height = '0px';

        cropOverlay.onmousemove = (me) => {
            const w = me.clientX - cropStartX;
            const h = me.clientY - cropStartY;
            cropArea.style.left = Math.min(cropStartX, me.clientX) + 'px';
            cropArea.style.top = Math.min(cropStartY, me.clientY) + 'px';
            cropArea.style.width = Math.abs(w) + 'px';
            cropArea.style.height = Math.abs(h) + 'px';
        };

        cropOverlay.onmouseup = () => {
            cropOverlay.onmousemove = null;
        };
    };
}

document.getElementById('confirmCrop').onclick = () => {
    const cropArea = document.getElementById('cropArea');
    const rect = cropArea.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const scale = canvas.width / canvasRect.width;

    const x = (rect.left - canvasRect.left) * scale;
    const y = (rect.top - canvasRect.top) * scale;
    const w = rect.width * scale;
    const h = rect.height * scale;

    const temp = document.createElement('canvas');
    temp.width = w; temp.height = h;
    temp.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, w, h);

    canvas.width = w; canvas.height = h;
    ctx.drawImage(temp, 0, 0);

    annotations = [];
    setupAnnotationCanvas();
    document.getElementById('cropOverlay').classList.add('hidden');
};

document.getElementById('cancelCrop').onclick = () => document.getElementById('cropOverlay').classList.add('hidden');

init();
