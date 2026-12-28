import { memo, useEffect, useRef } from 'react';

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

const RemoteParticipantTile = memo(function RemoteParticipantTile({
    peer,
    stream,
    deafened,
    canKick,
    onKick,
}) {
    const videoRef = useRef(null);
    const audioRef = useRef(null);

    const hasVideo = Boolean(
        stream &&
            stream.getVideoTracks().some((t) => t.readyState === 'live') &&
            (peer.videoEnabled !== false || peer.screenSharing)
    );

    useEffect(() => {
        const videoEl = videoRef.current;
        if (!videoEl) return;
        if (videoEl.srcObject !== (stream || null)) {
            videoEl.srcObject = stream || null;
        }
        if (stream && hasVideo) {
            videoEl.play?.().catch(() => {});
        }
    }, [stream, hasVideo]);

    useEffect(() => {
        const audioEl = audioRef.current;
        if (!audioEl) return;
        if (audioEl.srcObject !== (stream || null)) {
            audioEl.srcObject = stream || null;
        }
        audioEl.muted = Boolean(deafened);
        if (stream && !deafened) {
            audioEl.play?.().catch(() => {});
        }
    }, [stream, deafened]);

    const hue = getHue(peer.userName);

    return (
        <div
            className={`participant-card${peer.speaking ? ' speaking' : ''}${peer.screenSharing ? ' screen-sharing' : ''}${hasVideo ? ' video-on' : ''}`}
        >
            <video
                ref={videoRef}
                className="participant-video"
                autoPlay
                muted
                playsInline
                hidden={!hasVideo}
            />
            <audio ref={audioRef} autoPlay playsInline />
            <div
                className="participant-avatar"
                style={{ backgroundColor: `hsl(${hue}, 56%, 50%)` }}
            >
                {getInitials(peer.userName)}
            </div>
            <div className="participant-name">
                {peer.userName}
                {peer.isHost ? ' · Host' : ''}
                {peer.screenSharing ? ' · sharing' : ''}
            </div>
            <div className="participant-status">
                <i
                    className={`fas ${peer.audioEnabled !== false ? 'fa-microphone' : 'fa-microphone-slash'}`}
                />
                <i
                    className={`fas ${hasVideo ? 'fa-video' : 'fa-video-slash'}`}
                />
                {peer.speaking && (
                    <div className="speaking-wave">
                        <span />
                        <span />
                        <span />
                    </div>
                )}
            </div>
            {peer.handRaised && (
                <div className="hand-raised-badge">
                    <i className="fas fa-hand-paper" /> Hand raised
                </div>
            )}
            {canKick && !peer.isHost && (
                <button
                    type="button"
                    className="participant-kick-btn"
                    title={`Remove ${peer.userName}`}
                    aria-label={`Remove ${peer.userName}`}
                    onClick={() => onKick?.(peer)}
                >
                    <i className="fas fa-user-slash" />
                </button>
            )}
        </div>
    );
});

export default RemoteParticipantTile;
