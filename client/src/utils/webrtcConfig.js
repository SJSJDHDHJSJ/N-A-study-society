export function getRtcConfig() {
    const iceServers = [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
    ];

    const turnUrl = import.meta.env.VITE_TURN_URL;
    if (turnUrl) {
        iceServers.push({
            urls: turnUrl,
            username: import.meta.env.VITE_TURN_USER || undefined,
            credential: import.meta.env.VITE_TURN_CRED || undefined,
        });
    }

    return {
        iceServers,
        iceCandidatePoolSize: 4,
    };
}

export function buildMediaConstraints(camId = '', micId = '', includeVideo = true) {
    return {
        audio: {
            ...(micId ? { deviceId: { exact: micId } } : {}),
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
        },
        video: includeVideo
            ? {
                  ...(camId ? { deviceId: { exact: camId } } : {}),
                  width: { ideal: 1280, max: 1280 },
                  height: { ideal: 720, max: 720 },
                  frameRate: { ideal: 24, max: 24 },
              }
            : false,
    };
}
