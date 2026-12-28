import { pipeline } from '@huggingface/transformers';

const MODEL_ID = 'Xenova/trocr-small-handwritten';
let recognizerPromise;

async function getRecognizer(requestId) {
    if (!recognizerPromise) {
        recognizerPromise = pipeline('image-to-text', MODEL_ID, {
            dtype: 'q8',
            progress_callback: (progress) => {
                self.postMessage({ type: 'progress', requestId, progress });
            },
        }).catch((error) => {
            recognizerPromise = null;
            throw error;
        });
    }
    return recognizerPromise;
}

self.addEventListener('message', async (event) => {
    const { requestId, image } = event.data;
    let imageUrl;
    try {
        const recognizer = await getRecognizer(requestId);
        imageUrl = URL.createObjectURL(image);
        const result = await recognizer(imageUrl);
        const text = Array.isArray(result)
            ? result.map((entry) => entry.generated_text || '').join('\n')
            : result.text || '';
        self.postMessage({ type: 'result', requestId, text });
    } catch (error) {
        self.postMessage({
            type: 'error',
            requestId,
            message: error.message || 'Handwriting recognition failed.',
        });
    } finally {
        if (imageUrl) URL.revokeObjectURL(imageUrl);
    }
});
