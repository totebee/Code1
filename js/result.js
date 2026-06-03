const extpay = ExtPay('kit');
let userPaid = false;
let currentTool = null;
let annotations = [];

async function checkUser() {
    try {
        const user = await extpay.getUser();
        userPaid = user.paid;
        if (userPaid) {
            document.getElementById('goPremium').classList.add('hidden');
            document.querySelector('.premium-only').classList.remove('locked');
            document.getElementById('filenameInput').placeholder = 'Filename';
            document.getElementById('filenameInput').classList.remove('premium-input');
        } else {
            document.querySelector('.premium-only').classList.add('locked');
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

        const {captures, totalWidth, totalHeight, devicePixelRatio, crop} = response;
        const canvas = document.getElementById('resultCanvas');
        const ctx = canvas.getContext('2d');

        // Initial full size for stitching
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

function setupAnnotationCanvas() {
    const mainCanvas = document.getElementById('resultCanvas');
    const annCanvas = document.getElementById('annotationCanvas');
    annCanvas.width = mainCanvas.width;
    annCanvas.height = mainCanvas.height;
    annCanvas.style.width = mainCanvas.clientWidth + 'px';
    annCanvas.style.height = mainCanvas.clientHeight + 'px';

    const ctx = annCanvas.getContext('2d');
    let isDrawing = false;
    let startX, startY;

    annCanvas.onmousedown = (e) => {
        if (!currentTool) return;
        isDrawing = true;
        const rect = annCanvas.getBoundingClientRect();
        const scaleX = annCanvas.width / rect.width;
        const scaleY = annCanvas.height / rect.height;
        startX = (e.clientX - rect.left) * scaleX;
        startY = (e.clientY - rect.top) * scaleY;
    };

    annCanvas.onmousemove = (e) => {
        if (!isDrawing) return;
        const rect = annCanvas.getBoundingClientRect();
        const scaleX = annCanvas.width / rect.width;
        const scaleY = annCanvas.height / rect.height;
        const currX = (e.clientX - rect.left) * scaleX;
        const currY = (e.clientY - rect.top) * scaleY;

        drawAllAnnotations();
        drawPreview(startX, startY, currX, currY);
    };

    annCanvas.onmouseup = (e) => {
        if (!isDrawing) return;
        isDrawing = false;
        const rect = annCanvas.getBoundingClientRect();
        const scaleX = annCanvas.width / rect.width;
        const scaleY = annCanvas.height / rect.height;
        const endX = (e.clientX - rect.left) * scaleX;
        const endY = (e.clientY - rect.top) * scaleY;

        if (currentTool === 'text') {
            const text = prompt('Enter text:');
            if (text) {
                annotations.push({type: 'text', x: endX, y: endY, text: text});
            }
        } else {
            annotations.push({type: currentTool, x1: startX, y1: startY, x2: endX, y2: endY});
        }
        drawAllAnnotations();
    };
}

function drawPreview(x1, y1, x2, y2) {
    const ctx = document.getElementById('annotationCanvas').getContext('2d');
    ctx.strokeStyle = '#ff0000';
    ctx.lineWidth = 5;
    ctx.fillStyle = '#ff0000';
    ctx.font = '30px Arial';

    if (currentTool === 'rect') {
        ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
    } else if (currentTool === 'arrow') {
        drawArrow(ctx, x1, y1, x2, y2);
    }
}

function drawAllAnnotations() {
    const annCanvas = document.getElementById('annotationCanvas');
    const ctx = annCanvas.getContext('2d');
    ctx.clearRect(0, 0, annCanvas.width, annCanvas.height);
    ctx.strokeStyle = '#ff0000';
    ctx.lineWidth = 5;
    ctx.fillStyle = '#ff0000';
    ctx.font = '30px Arial';

    annotations.forEach(ann => {
        if (ann.type === 'rect') {
            ctx.strokeRect(ann.x1, ann.y1, ann.x2 - ann.x1, ann.y2 - ann.y1);
        } else if (ann.type === 'arrow') {
            drawArrow(ctx, ann.x1, ann.y1, ann.x2, ann.y2);
        } else if (ann.type === 'text') {
            ctx.fillText(ann.text, ann.x, ann.y);
        }
    });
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
        if (!userPaid) {
            extpay.openPaymentPage();
            return;
        }
        if (btn.id === 'clearAnnotations') {
            annotations = [];
            drawAllAnnotations();
            return;
        }

        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        if (currentTool === btn.id.replace('draw', '').toLowerCase()) {
            currentTool = null;
            document.getElementById('annotationCanvas').classList.remove('active');
        } else {
            btn.classList.add('active');
            currentTool = btn.id.replace('draw', '').toLowerCase();
            document.getElementById('annotationCanvas').classList.add('active');
        }
    });
});

document.getElementById('downloadBtn').addEventListener('click', async () => {
    const format = document.getElementById('formatSelect').value;

    if (format !== 'png' && !userPaid) {
        extpay.openPaymentPage();
        return;
    }

    // Merge canvases
    const mainCanvas = document.getElementById('resultCanvas');
    const annCanvas = document.getElementById('annotationCanvas');
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = mainCanvas.width;
    finalCanvas.height = mainCanvas.height;
    const ctx = finalCanvas.getContext('2d');
    ctx.drawImage(mainCanvas, 0, 0);
    ctx.drawImage(annCanvas, 0, 0);

    const filename = getFilename(format);

    if (format === 'pdf') {
        const { jsPDF } = window.jspdf;
        const imgData = finalCanvas.toDataURL('image/jpeg', 0.9);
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
        doc.save(filename);
    } else {
        const mimeType = format === 'webp' ? 'image/webp' : (format === 'jpg' ? 'image/jpeg' : 'image/png');
        const link = document.createElement('a');
        link.download = filename;
        link.href = finalCanvas.toDataURL(mimeType, 0.9);
        link.click();
    }
});

function getFilename(ext) {
    const input = document.getElementById('filenameInput');
    let name = input.value.trim();
    if (!name || !userPaid) {
        name = `screenshot_${new Date().getTime()}`;
    }
    return name.endsWith('.' + ext) ? name : `${name}.${ext}`;
}

document.getElementById('goPremium').addEventListener('click', () => extpay.openPaymentPage());

init();
