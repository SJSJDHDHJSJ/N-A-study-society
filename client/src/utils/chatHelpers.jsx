export const STATUS_OPTIONS = [
    { id: 'online', label: 'Online', color: '#22c55e', desc: 'Available to study & chat' },
    { id: 'idle', label: 'Idle', color: '#f59e0b', desc: 'Away for a short break' },
    { id: 'dnd', label: 'Do Not Disturb', color: '#ef4444', desc: 'Mutes chat notifications' },
    { id: 'offline', label: 'Invisible', color: '#8b95a5', desc: 'Appear offline to others' },
];

export function getStatusMeta(statusId) {
    return STATUS_OPTIONS.find((s) => s.id === statusId) || STATUS_OPTIONS[3];
}

let sharedAudioCtx = null;

export function playNotificationChime() {
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
        if (sharedAudioCtx.state === 'suspended') {
            sharedAudioCtx.resume().catch(() => {});
        }
        const now = sharedAudioCtx.currentTime;
        const osc = sharedAudioCtx.createOscillator();
        const gain = sharedAudioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, now); // D5
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.11); // A5
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.connect(gain);
        gain.connect(sharedAudioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.25);
    } catch {
        // Ignore audio blocked errors
    }
}

export function renderMessageWithLinks(text, onJoinInvite) {
    const raw = String(text || '');
    if (!raw) return null;

    const urlRegex = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;
    const parts = [];
    let lastIndex = 0;
    let match;
    let key = 0;

    while ((match = urlRegex.exec(raw)) !== null) {
        if (match.index > lastIndex) {
            parts.push(raw.slice(lastIndex, match.index));
        }
        const rawUrl = match[0];
        const href = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;

        // Detect Study Cafe video-room invite links (/voice-chat?room=CODE)
        let inviteCode = null;
        try {
            const parsed = new URL(href);
            if (
                parsed.pathname.includes('/voice-chat') &&
                parsed.searchParams.get('room')
            ) {
                inviteCode = parsed.searchParams.get('room').trim().toUpperCase();
            }
        } catch {
            // Regular URL fallback
        }

        if (inviteCode) {
            parts.push(
                <span key={`inv-${key++}`} className="chat-invite-card">
                    <span className="chat-invite-info">
                        <i className="fas fa-video" /> Study Room Invite: <strong>{inviteCode}</strong>
                    </span>
                    <button
                        type="button"
                        className="chat-invite-join-btn"
                        onClick={() => {
                            if (onJoinInvite) onJoinInvite(inviteCode);
                            else window.location.assign(href);
                        }}
                    >
                        Join Room
                    </button>
                </span>
            );
        } else {
            parts.push(
                <a
                    key={`lnk-${key++}`}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="chat-inline-link"
                >
                    {rawUrl}
                </a>
            );
        }

        lastIndex = urlRegex.lastIndex;
    }

    if (lastIndex < raw.length) {
        parts.push(raw.slice(lastIndex));
    }
    return parts;
}
