// Empty VITE_API_URL means same-origin requests (used by the Vite dev proxy).
export const API_BASE = import.meta.env.VITE_API_URL ?? '';

const TOKEN_KEY = 'studyCafeToken';

export function getAuthToken() {
    try {
        return localStorage.getItem(TOKEN_KEY) || '';
    } catch {
        return '';
    }
}

export function setAuthToken(token) {
    try {
        if (token) localStorage.setItem(TOKEN_KEY, token);
        else localStorage.removeItem(TOKEN_KEY);
    } catch {
        // Ignore storage errors
    }
}

export function clearAuthToken() {
    setAuthToken('');
}

export async function apiRequest(path, { method = 'GET', body, formData, auth = true } = {}) {
    const headers = {};
    if (auth) {
        const token = getAuthToken();
        if (token) headers.Authorization = `Bearer ${token}`;
    }

    let requestBody;
    if (formData) {
        requestBody = formData;
    } else if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        requestBody = JSON.stringify(body);
    }

    try {
        const response = await fetch(`${API_BASE}${path}`, {
            method,
            headers,
            body: requestBody,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            return {
                ok: false,
                status: response.status,
                data,
                error: data.error || data.message || `Request failed (${response.status})`,
                networkError: false,
            };
        }
        return { ok: true, status: response.status, data, error: null, networkError: false };
    } catch (err) {
        return {
            ok: false,
            status: 0,
            data: null,
            error:
                err instanceof TypeError
                    ? `Cannot reach Study Cafe backend at ${API_BASE}.`
                    : err?.message || 'Network error',
            networkError: true,
        };
    }
}

export async function uploadImageToCloud(fileOrBlob, kind = 'note-image', filename = 'image.png') {
    const token = getAuthToken();
    if (!token) {
        return { ok: false, error: 'Sign in to upload images to Cloudinary.' };
    }
    const formData = new FormData();
    if (fileOrBlob instanceof File) {
        formData.append('image', fileOrBlob);
    } else {
        formData.append('image', fileOrBlob, filename);
    }
    formData.append('kind', kind);

    const res = await apiRequest('/uploads/image', {
        method: 'POST',
        formData,
        auth: true,
    });
    if (!res.ok) return { ok: false, error: res.error, status: res.status };
    return {
        ok: true,
        url: res.data?.image?.url || '',
        public_id: res.data?.image?.public_id || '',
        image: res.data?.image,
    };
}

export async function uploadFileToCloud(fileOrBlob, kind = 'document', filename = 'file') {
    const token = getAuthToken();
    if (!token) {
        return { ok: false, error: 'Sign in to upload files to Cloudinary.' };
    }
    const formData = new FormData();
    if (fileOrBlob instanceof File) {
        formData.append('file', fileOrBlob);
    } else {
        formData.append('file', fileOrBlob, filename);
    }
    formData.append('kind', kind);

    const res = await apiRequest('/uploads/file', {
        method: 'POST',
        formData,
        auth: true,
    });
    if (!res.ok) return { ok: false, error: res.error, status: res.status };
    return {
        ok: true,
        url: res.data?.file?.url || '',
        public_id: res.data?.file?.public_id || '',
        file: res.data?.file,
    };
}

export async function streamSseRequest(path, body, { onChunk } = {}) {
    const token = getAuthToken();
    if (!token) {
        throw new Error('Please sign in to use live Gemini AI.');
    }

    let response;
    try {
        response = await fetch(`${API_BASE}${path}`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
                Accept: 'text/event-stream',
            },
            body: JSON.stringify(body),
        });
    } catch {
        throw new Error(`Cannot reach Study Cafe backend at ${API_BASE}. Make sure the server is running.`);
    }

    if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || errBody.message || 'Live AI is unavailable right now.');
    }
    if (!response.body) {
        throw new Error('Streaming is not supported in this browser.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let completed = false;
    let fullText = '';

    const processEventBlock = (eventBlock) => {
        const lines = eventBlock.split('\n');
        const eventType = lines.find((line) => line.startsWith('event:'))?.slice(6).trim();
        const data = lines.find((line) => line.startsWith('data:'))?.slice(5).trim();
        if (!data) return false;
        if (eventType === 'error') {
            const parsedErr = JSON.parse(data);
            throw new Error(parsedErr.error || 'Live AI stream failed.');
        }
        if (data === '[DONE]') return true;
        const parsed = JSON.parse(data);
        if (typeof parsed.text === 'string') {
            fullText += parsed.text;
            onChunk?.(parsed.text);
        }
        return false;
    };

    while (!completed) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const eventBlock of events) {
            if (processEventBlock(eventBlock)) {
                completed = true;
                break;
            }
        }
        if (done) completed = true;
    }

    if (buffer.trim()) {
        processEventBlock(buffer);
    }

    return fullText;
}
