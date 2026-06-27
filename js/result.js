const extpay = ExtPay('kit');
let userPaid = false;
let pageData = { title: 'screenshot', url: '' };

const canvas = document.getElementById('resultCanvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const annotationCanvas = document.getElementById('annotationCanvas');
const actx = annotationCanvas.getContext('2d');

let annotations = [];
let redoStack = [];
let currentTool = 'select';
let isDrawing = false;
let startX, startY;
let currentAnnotation = null;

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.body.classList.add('paid');
            document.getElementById('goPremium').classList.add('hidden');
            document.getElementById('annotationToolbar').classList.remove('hidden');
            document.getElementById('canvasContainer').classList.add('is-annotating');

            document.querySelectorAll('.premium-btn').forEach(btn => {
                btn.textContent = btn.textContent.replace('(PRO)', '').trim();
            });
            document.querySelectorAll('.premium-input').forEach(input => {
                input.placeholder = input.placeholder.replace('(PRO)', '').trim();
            });
            // Update select options
            const exportSelect = document.getElementById('exportFormat');
            Array.from(exportSelect.options).forEach(opt => {
                opt.textContent = opt.textContent.replace('(PRO)', '').trim();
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
            document.getElementById('loading').innerHTML = '<p>No screenshot data found. Capture might have been cleared from local storage.</p>';
            return;
        }

        const {captures, totalWidth, totalHeight, devicePixelRatio, crop, title, url} = response;
        pageData = { title, url };

        let finalWidth = totalWidth * devicePixelRatio;
        let finalHeight = totalHeight * devicePixelRatio;

        // If it's a cropped capture
        if (crop) {
            canvas.width = crop.width * devicePixelRatio;
            canvas.height = crop.height * devicePixelRatio;

            // Temporary canvas to stitch everything then crop
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = finalWidth;
            tempCanvas.height = finalHeight;
            const tctx = tempCanvas.getContext('2d');

            for (const capture of captures) {
                await new Promise((resolve) => {
                    const img = new Image();
                    img.onload = () => {
                        tctx.drawImage(img, capture.x * devicePixelRatio, capture.y * devicePixelRatio);
                        resolve();
                    };
                    img.src = capture.dataUrl;
                });
            }

            ctx.drawImage(tempCanvas,
                crop.x * devicePixelRatio, crop.y * devicePixelRatio,
                crop.width * devicePixelRatio, crop.height * devicePixelRatio,
                0, 0, canvas.width, canvas.height
            );
        } else {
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
        }

        setupAnnotationCanvas();
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');
    });
}

function setupAnnotationCanvas() {
    annotationCanvas.width = canvas.width;
    annotationCanvas.height = canvas.height;
    annotationCanvas.style.width = canvas.clientWidth + 'px';
    annotationCanvas.style.height = canvas.clientHeight + 'px';

    window.addEventListener('resize', () => {
        annotationCanvas.style.width = canvas.clientWidth + 'px';
        annotationCanvas.style.height = canvas.clientHeight + 'px';
    });
}

// Tool Selection
document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        if (btn.id === 'undoBtn' || btn.id === 'redoBtn') return;

        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = btn.id.replace('tool', '').toLowerCase();
    });
});

// Mouse Events for Annotations
annotationCanvas.addEventListener('mousedown', (e) => {
    if (currentTool === 'select') return;

    isDrawing = true;
    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;

    startX = (e.clientX - rect.left) * scaleX;
    startY = (e.clientY - rect.top) * scaleY;

    currentAnnotation = {
        type: currentTool,
        x1: startX,
        y1: startY,
        x2: startX,
        y2: startY,
        color: '#2563eb',
        lineWidth: 4
    };
});

annotationCanvas.addEventListener('mousemove', (e) => {
    if (!isDrawing) return;

    const rect = annotationCanvas.getBoundingClientRect();
    const scaleX = annotationCanvas.width / rect.width;
    const scaleY = annotationCanvas.height / rect.height;

    currentAnnotation.x2 = (e.clientX - rect.left) * scaleX;
    currentAnnotation.y2 = (e.clientY - rect.top) * scaleY;

    render();
});

annotationCanvas.addEventListener('mouseup', () => {
    if (!isDrawing) return;
    isDrawing = false;

    if (currentTool === 'text') {
        const text = prompt('Enter text:');
        if (text) {
            currentAnnotation.text = text;
            addAnnotation(currentAnnotation);
        }
    } else {
        addAnnotation(currentAnnotation);
    }
    currentAnnotation = null;
    render();
});

function addAnnotation(ann) {
    annotations.push(ann);
    redoStack = []; // Clear redo on new action
}

function render() {
    actx.clearRect(0, 0, annotationCanvas.width, annotationCanvas.height);

    annotations.forEach(drawAnnotation);
    if (currentAnnotation) {
        drawAnnotation(currentAnnotation);
    }
}

function drawAnnotation(ann) {
    actx.strokeStyle = ann.color;
    actx.fillStyle = ann.color;
    actx.lineWidth = ann.lineWidth;
    actx.lineCap = 'round';

    switch (ann.type) {
        case 'rect':
            actx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
            break;
        case 'arrow':
            drawArrow(actx, ann.x1, ann.y1, ann.x2, ann.y2);
            break;
        case 'text':
            actx.font = '24px Arial';
            actx.fillText(ann.text, ann.x1, ann.y1);
            break;
        case 'blur':
            drawBlur(ann);
            break;
    }
}

function drawArrow(ctx, x1, y1, x2, y2) {
    const headLength = 20;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const angle = Math.atan2(dy, dx);

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLength * Math.cos(angle - Math.PI / 6), y2 - headLength * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headLength * Math.cos(angle + Math.PI / 6), y2 - headLength * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
}

function drawBlur(ann) {
    const x = Math.min(ann.x1, ann.x2);
    const y = Math.min(ann.y1, ann.y2);
    const w = Math.abs(ann.x2 - ann.x1);
    const h = Math.abs(ann.y2 - ann.y1);

    if (w < 1 || h < 1) return;

    // For preview, just draw a dashed rect
    actx.setLineDash([5, 5]);
    actx.strokeRect(x, y, w, h);
    actx.setLineDash([]);
}

// Undo/Redo
document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('redoBtn').addEventListener('click', redo);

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

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'z') {
        undo();
    } else if (e.ctrlKey && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {
        redo();
    }
});

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    let filename = input.value || 'screenshot_{title}_{date}';

    if (userPaid) {
        const now = new Date();
        filename = filename
            .replace('{title}', pageData.title || 'capture')
            .replace('{url}', (pageData.url || '').replace(/https?:\/\//, '').split('/')[0])
            .replace('{date}', now.toLocaleDateString().replace(/\//g, '-'))
            .replace('{time}', now.toLocaleTimeString().replace(/:/g, '-'));

        // Sanitize
        filename = filename.replace(/[<>:"\/\\|?*]/g, '_');
    } else {
        filename = `screenshot_${new Date().getTime()}`;
    }

    return filename.endsWith('.' + extension) ? filename : filename + '.' + extension;
}

document.getElementById('downloadBtn').addEventListener('click', () => {
    const format = document.getElementById('exportFormat').value;
    const quality = format === 'png' ? undefined : 0.8;

    // Combine canvases
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = canvas.width;
    finalCanvas.height = canvas.height;
    const fctx = finalCanvas.getContext('2d');

    fctx.drawImage(canvas, 0, 0);

    // Apply blurs directly to the image data for the final export
    annotations.filter(a => a.type === 'blur').forEach(ann => {
        const x = Math.min(ann.x1, ann.x2);
        const y = Math.min(ann.y1, ann.y2);
        const w = Math.abs(ann.x2 - ann.x1);
        const h = Math.abs(ann.y2 - ann.y1);

        if (w > 0 && h > 0) {
            fctx.filter = 'blur(10px)';
            fctx.drawImage(finalCanvas, x, y, w, h, x, y, w, h);
            fctx.filter = 'none';
        }
    });

    fctx.drawImage(annotationCanvas, 0, 0);

    const link = document.createElement('a');
    link.download = getFilename(format);
    link.href = finalCanvas.toDataURL(`image/${format}`, quality);
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;

    // Combine canvases for PDF
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = canvas.width;
    finalCanvas.height = canvas.height;
    const fctx = finalCanvas.getContext('2d');
    fctx.drawImage(canvas, 0, 0);
    // Apply blurs
    annotations.filter(a => a.type === 'blur').forEach(ann => {
        const x = Math.min(ann.x1, ann.x2);
        const y = Math.min(ann.y1, ann.y2);
        const w = Math.abs(ann.x2 - ann.x1);
        const h = Math.abs(ann.y2 - ann.y1);
        if (w > 0 && h > 0) {
            fctx.filter = 'blur(10px)';
            fctx.drawImage(finalCanvas, x, y, w, h, x, y, w, h);
            fctx.filter = 'none';
        }
    });
    fctx.drawImage(annotationCanvas, 0, 0);

    const imgData = finalCanvas.toDataURL('image/jpeg', 0.75);

    const pdfWidth = 210;
    const pdfPageHeight = 297;
    const imgWidth = pdfWidth;
    const imgHeight = (finalCanvas.height * imgWidth) / finalCanvas.width;

    const doc = new jsPDF('p', 'mm', 'a4');

    if (imgHeight <= pdfPageHeight) {
        doc.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight);
    } else {
        let heightLeft = imgHeight;
        let position = 0;
        let page = 1;

        while (heightLeft > 0) {
            doc.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
            heightLeft -= pdfPageHeight;
            position -= pdfPageHeight;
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

init();
