import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

function getInitials(name) {
    return (
        String(name || 'S')
            .split(/\s+/)
            .map((w) => w[0])
            .join('')
            .toUpperCase()
            .slice(0, 2) || 'S'
    );
}

function getHue(name) {
    return Math.abs([...String(name || 'Student')].reduce((s, ch) => s + ch.charCodeAt(0), 0)) % 360;
}

function formatExpiry(expiresAt) {
    if (!expiresAt) return 'Expires in 3 days';
    const ms = new Date(expiresAt).getTime() - Date.now();
    if (ms <= 0) return 'Expired';
    const hours = Math.ceil(ms / (60 * 60 * 1000));
    if (hours >= 24) {
        const days = Math.floor(hours / 24);
        const rem = hours % 24;
        return `Expires in ${days}d${rem ? ` ${rem}h` : ''}`;
    }
    return `Expires in ${hours}h`;
}

export default function PreJoinPreviewModal({
    open,
    roomMeta,
    userName,
    previewStream,
    audioEnabled,
    videoEnabled,
    onToggleAudio,
    onToggleVideo,
    cameras,
    mics,
    selectedCamera,
    selectedMic,
    onCameraChange,
    onMicChange,
    joinState, // 'ready' | 'knocking' | 'waiting_for_host' | 'denied' | 'expired'
    joinMessage,
    onPrimaryAction,
    onCancel,
}) {
    const previewVideoRef = useRef(null);

    const hasPreviewVideo = Boolean(
        videoEnabled &&
            previewStream &&
            previewStream.getVideoTracks().some((t) => t.readyState === 'live')
    );

    useEffect(() => {
        const el = previewVideoRef.current;
        if (!el) return;
        if (el.srcObject !== (previewStream || null)) {
            el.srcObject = previewStream || null;
        }
        if (previewStream && hasPreviewVideo) {
            el.play?.().catch(() => {});
        }
    }, [previewStream, hasPreviewVideo, open]);

    if (!open || !roomMeta) return null;

    const canDirectJoin =
        roomMeta.isHost || (roomMeta.isApproved && roomMeta.hostOnline);
    const needsHostWait = !roomMeta.isHost && !roomMeta.hostOnline;

    let actionLabel = 'Join now';
    let actionIcon = 'fa-right-to-bracket';
    let actionDisabled = false;

    if (joinState === 'knocking') {
        actionLabel = 'Asking to join...';
        actionIcon = 'fa-spinner fa-spin';
        actionDisabled = true;
    } else if (joinState === 'waiting_for_host' || (needsHostWait && joinState === 'ready')) {
        actionLabel = 'Waiting for host to join...';
        actionIcon = 'fa-clock';
        actionDisabled = true;
    } else if (joinState === 'denied') {
        actionLabel = 'Request declined';
        actionIcon = 'fa-ban';
        actionDisabled = true;
    } else if (joinState === 'expired') {
        actionLabel = 'Link expired';
        actionIcon = 'fa-hourglass-end';
        actionDisabled = true;
    } else if (canDirectJoin) {
        actionLabel = roomMeta.isHost ? 'Open Room' : 'Join now';
        actionIcon = 'fa-video';
    } else {
        actionLabel = 'Ask to join';
        actionIcon = 'fa-hand-paper';
    }

    const hue = getHue(userName);

    return createPortal(
        <div className="gmeet-preview-overlay" onClick={onCancel}>
            <div
                className="gmeet-preview-card"
                role="dialog"
                aria-modal="true"
                aria-label="Pre-join preview"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="gmeet-preview-media">
                    <video
                        ref={previewVideoRef}
                        className="gmeet-preview-video"
                        autoPlay
                        muted
                        playsInline
                        hidden={!hasPreviewVideo}
                    />
                    {!hasPreviewVideo && (
                        <div
                            className="gmeet-preview-avatar"
                            style={{ backgroundColor: `hsl(${hue}, 56%, 50%)` }}
                        >
                            {getInitials(userName)}
                        </div>
                    )}
                    <div className="gmeet-preview-toggles">
                        <button
                            type="button"
                            className={`gmeet-circle-btn${!audioEnabled ? ' is-off' : ''}`}
                            onClick={onToggleAudio}
                            title={audioEnabled ? 'Mute mic' : 'Unmute mic'}
                            aria-label={audioEnabled ? 'Mute microphone' : 'Unmute microphone'}
                        >
                            <i className={`fas ${audioEnabled ? 'fa-microphone' : 'fa-microphone-slash'}`} />
                        </button>
                        <button
                            type="button"
                            className={`gmeet-circle-btn${!videoEnabled ? ' is-off' : ''}`}
                            onClick={onToggleVideo}
                            title={videoEnabled ? 'Turn camera off' : 'Turn camera on'}
                            aria-label={videoEnabled ? 'Turn camera off' : 'Turn camera on'}
                        >
                            <i className={`fas ${videoEnabled ? 'fa-video' : 'fa-video-slash'}`} />
                        </button>
                    </div>
                </div>

                <div className="gmeet-preview-info">
                    <span className="gmeet-preview-badge">
                        <i className={`fas ${roomMeta.visibility === 'private' ? 'fa-lock' : 'fa-globe'}`} />{' '}
                        {roomMeta.visibility === 'private' ? 'Private Room' : 'Public Room'} ·{' '}
                        {formatExpiry(roomMeta.expiresAt)}
                    </span>
                    <h2>{roomMeta.roomName || roomMeta.roomId}</h2>
                    <p className="gmeet-preview-meta">
                        Code: <strong>{roomMeta.roomId}</strong> · Host: {roomMeta.hostName}
                    </p>

                    <div className="gmeet-preview-status-note">
                        {joinMessage ||
                            (roomMeta.isHost
                                ? 'You are the host. You can admit or remove guests anytime.'
                                : roomMeta.isApproved && roomMeta.hostOnline
                                  ? 'You were already approved for this link — jump right in!'
                                  : needsHostWait
                                    ? 'The host is not in this room yet. You will enter as soon as they arrive.'
                                    : 'First time joining this link — click Ask to join so the host can let you in.')}
                    </div>

                    <div className="gmeet-preview-devices">
                        <select
                            className="vc-select"
                            value={selectedMic}
                            onChange={(e) => onMicChange(e.target.value)}
                            aria-label="Microphone device"
                        >
                            <option value="">Default microphone</option>
                            {mics.map((d) => (
                                <option key={d.deviceId} value={d.deviceId}>
                                    {d.label || 'Microphone'}
                                </option>
                            ))}
                        </select>
                        <select
                            className="vc-select"
                            value={selectedCamera}
                            onChange={(e) => onCameraChange(e.target.value)}
                            aria-label="Camera device"
                        >
                            <option value="">Default camera</option>
                            {cameras.map((d) => (
                                <option key={d.deviceId} value={d.deviceId}>
                                    {d.label || 'Camera'}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="gmeet-preview-actions">
                        <button type="button" className="vc-btn" onClick={onCancel}>
                            Cancel
                        </button>
                        <button
                            type="button"
                            className="vc-btn primary"
                            disabled={actionDisabled}
                            onClick={onPrimaryAction}
                        >
                            <i className={`fas ${actionIcon}`} /> {actionLabel}
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
}
