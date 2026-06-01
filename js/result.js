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

    chrome.runtime.sendMessage({action: 'get_captures'}, async (response) => {
        if (!response) {
            document.getElementById('loading').innerHTML = '<p>No screenshot data found. Please try again.</p>';
            return;
        }

        const {captures, totalWidth, totalHeight, devicePixelRatio} = response;
        const canvas = document.getElementById('resultCanvas');
        const ctx = canvas.getContext('2d');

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

        document.getElementById('loading').classList.add('hidden');
        document.getElementById('canvasContainer').classList.remove('hidden');
    });
}

function getFilename(extension) {
    const input = document.getElementById('filenameInput');
    if (userPaid && input.value) {
        return input.value.endsWith('.' + extension) ? input.value : input.value + '.' + extension;
    }
    return `screenshot_${new Date().getTime()}.${extension}`;
}

document.getElementById('downloadPng').addEventListener('click', () => {
    const canvas = document.getElementById('resultCanvas');
    const link = document.createElement('a');
    link.download = getFilename('png');
    link.href = canvas.toDataURL('image/png');
    link.click();
});

document.getElementById('downloadPdf').addEventListener('click', async () => {
    if (!userPaid) {
        extpay.openPaymentPage();
        return;
    }

    const { jsPDF } = window.jspdf;
    const canvas = document.getElementById('resultCanvas');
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
