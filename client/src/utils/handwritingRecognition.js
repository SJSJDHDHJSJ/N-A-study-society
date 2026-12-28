let recognitionWorker = null;
let nextRequestId = 0;
const pendingRequests = new Map();

function getRecognitionWorker() {
    if (recognitionWorker) return recognitionWorker;

    recognitionWorker = new Worker(
        new URL('./handwritingRecognition.worker.js', import.meta.url),
        { type: 'module' }
    );
    recognitionWorker.addEventListener('message', (event) => {
        const request = pendingRequests.get(event.data.requestId);
        if (!request) return;
        if (event.data.type === 'progress') {
            request.onProgress?.(event.data.progress);
        } else {
            pendingRequests.delete(event.data.requestId);
            if (event.data.type === 'result') request.resolve(event.data.text);
            else request.reject(new Error(event.data.message || 'Handwriting recognition failed.'));
        }
    });
    recognitionWorker.addEventListener('error', (event) => {
        const error = new Error(event.message || 'The handwriting recognition worker stopped.');
        for (const request of pendingRequests.values()) request.reject(error);
        pendingRequests.clear();
        recognitionWorker?.terminate();
        recognitionWorker = null;
    });

    return recognitionWorker;
}

function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
            if (!blob) {
                reject(new Error('Could not prepare a handwriting line for recognition.'));
                return;
            }
            resolve(blob);
        }, 'image/png');
    });
}

function cropHandwritingLines(canvas) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Could not read the handwriting layer.');

    const { width, height } = canvas;
    const { data } = ctx.getImageData(0, 0, width, height);
    const rowBounds = Array.from({ length: height }, () => [width, -1]);
    let left = width;
    let right = -1;

    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const alpha = data[(y * width + x) * 4 + 3];
            if (alpha < 24) continue;
            rowBounds[y][0] = Math.min(rowBounds[y][0], x);
            rowBounds[y][1] = Math.max(rowBounds[y][1], x);
            left = Math.min(left, x);
            right = Math.max(right, x);
        }
    }

    if (right < left) return [];

    const maxLineGap = Math.max(8, Math.round(height * 0.006));
    const rows = [];
    let lineStart = -1;
    let previousInkRow = -1;
    for (let y = 0; y < height; y += 1) {
        if (rowBounds[y][1] < rowBounds[y][0]) continue;
        if (lineStart < 0) lineStart = y;
        if (previousInkRow >= 0 && y - previousInkRow > maxLineGap) {
            rows.push([lineStart, previousInkRow]);
            lineStart = y;
        }
        previousInkRow = y;
    }
    if (lineStart >= 0) rows.push([lineStart, previousInkRow]);

    return rows.map(([top, bottom]) => {
        let lineLeft = width;
        let lineRight = -1;
        for (let y = top; y <= bottom; y += 1) {
            if (rowBounds[y][1] < rowBounds[y][0]) continue;
            lineLeft = Math.min(lineLeft, rowBounds[y][0]);
            lineRight = Math.max(lineRight, rowBounds[y][1]);
        }

        const lineHeight = bottom - top + 1;
        const padding = Math.max(12, Math.round(lineHeight * 0.2));
        const cropLeft = Math.max(0, lineLeft - padding);
        const cropTop = Math.max(0, top - padding);
        const cropRight = Math.min(width - 1, lineRight + padding);
        const cropBottom = Math.min(height - 1, bottom + padding);
        const cropWidth = cropRight - cropLeft + 1;
        const cropHeight = cropBottom - cropTop + 1;
        const imageData = ctx.getImageData(cropLeft, cropTop, cropWidth, cropHeight);
        for (let i = 0; i < imageData.data.length; i += 4) {
            const coverage = imageData.data[i + 3] / 255;
            const gray = Math.round(255 - coverage * 235);
            imageData.data[i] = gray;
            imageData.data[i + 1] = gray;
            imageData.data[i + 2] = gray;
            imageData.data[i + 3] = 255;
        }

        const lineCanvas = document.createElement('canvas');
        lineCanvas.width = cropWidth;
        lineCanvas.height = cropHeight;
        const lineCtx = lineCanvas.getContext('2d');
        if (!lineCtx) throw new Error('Could not prepare a handwriting line for recognition.');
        lineCtx.putImageData(imageData, 0, 0);
        return lineCanvas;
    });
}

export async function recognizeHandwritingInk(canvas, onProgress) {
    if (!canvas) throw new Error('There is no handwriting layer to recognize.');
    const lines = cropHandwritingLines(canvas);
    if (lines.length === 0) throw new Error('No handwritten strokes were found on this page.');

    const worker = getRecognitionWorker();
    const recognizedLines = [];
    for (let index = 0; index < lines.length; index += 1) {
        const image = await canvasToBlob(lines[index]);
        const requestId = ++nextRequestId;
        const result = new Promise((resolve, reject) => {
            pendingRequests.set(requestId, {
                resolve,
                reject,
                onProgress: (progress) => onProgress?.({
                    ...progress,
                    line: index + 1,
                    lineCount: lines.length,
                }),
            });
        });
        try {
            worker.postMessage({ requestId, image });
        } catch (error) {
            pendingRequests.delete(requestId);
            throw error;
        }
        const text = await result;
        if (text.trim()) recognizedLines.push(text.trim());
    }

    if (recognizedLines.length === 0) {
        throw new Error('No words could be recognized. Try darker, clearer handwriting.');
    }
    return recognizedLines.join('\n');
}
