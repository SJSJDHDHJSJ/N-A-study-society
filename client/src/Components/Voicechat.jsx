import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import CafeIcon from './CafeIcons';
import CommunityHub from './CommunityHub';
import RemoteParticipantTile from './RemoteParticipantTile';
import PreJoinPreviewModal from './PreJoinPreviewModal';
import { useCafe } from '../context/useCafe';
import { API_BASE, apiRequest, getAuthToken } from '../config/api';
import { safeReadJson, safeWriteJson } from '../context/cafeConstants';
import { playNotificationChime } from '../utils/chatHelpers';
import { buildMediaConstraints, getRtcConfig } from '../utils/webrtcConfig';
import MessageWithLinks from './MessageWithLinks';
import './Voicechat.css';

const PUBLIC_ROOMS_KEY = 'studyCafePublicRooms';
const SESSION_GOAL_KEY = 'studyCafeVoiceSessionGoal';
const CHECKLIST_KEY = 'studyCafeVoiceChecklist';

function createWelcomeMessage(roomName, code) {
    return {
        id: 'welcome',
        userName: 'Study Cafe',
        message: `Welcome to ${roomName} (${code}). Set your intention and settle in!`,
        createdAt: new Date().toISOString(),
    };
}

function generateRoomCode() {
    return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function getInitials(name) {
    return (
        String(name || 'S')
            .split(/\s+/)
            .map((word) => word[0])
            .join('')
            .toUpperCase()
            .slice(0, 2) || 'S'
    );
}

function getAvatarHue(name) {
    return Math.abs([...String(name || 'Student')].reduce((sum, ch) => sum + ch.charCodeAt(0), 0)) % 360;
}

function formatMeetingTimer(totalSeconds) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (hours > 0) {
        return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function stopMediaStream(stream) {
    if (!stream) return;
    stream.getTracks().forEach((track) => track.stop());
}

export default function Voicechat() {
    // Intentionally omit `now` so the 1-second clock tick NEVER re-renders Voicechat (zero lag!)
    const {
        profile,
        user,
        settings,
        updateSettings,
        isAuthenticated,
        showToast,
        addChatNotification,
        openConfirm,
    } = useCafe();
    const isAutumnTheme = true;
    const [hubView, setHubView] = useState('room'); // 'room' | 'community'
    const [autumnVoiceTab, setAutumnVoiceTab] = useState('coach'); // 'coach' | 'chat' | 'setup'
    const roomSocketRef = useRef(null);
    const [searchParams, setSearchParams] = useSearchParams();
    const activity = settings?.activityPresence || {};
    const notifyEnabled = activity.chatNotifications !== false && (activity.status || 'online') !== 'dnd';
    const soundEnabled = activity.notificationSound !== false && (activity.status || 'online') !== 'dnd';
    const voiceNotifyRef = useRef({ notifyEnabled, soundEnabled, userName: '' });

    const defaultName =
        profile.displayName ||
        profile.username ||
        user?.displayName ||
        localStorage.getItem('voiceChatName') ||
        'Student';

    const [userName, setUserName] = useState(defaultName);
    const [roomNameInput, setRoomNameInput] = useState('');
    const [roomInput, setRoomInput] = useState(() => (searchParams.get('room') || '').toUpperCase());
    const [visibility, setVisibility] = useState('public');
    const [publicRooms, setPublicRooms] = useState(() => {
        const stored = safeReadJson(PUBLIC_ROOMS_KEY, []);
        if (!Array.isArray(stored)) return [];
        return stored.filter((r) => r && r.roomId !== 'CAFE01' && r.roomId !== 'POMO25');
    });
    const [myRooms, setMyRooms] = useState([]);

    // Active room & WebRTC participant state
    const [activeRoomId, setActiveRoomId] = useState('');
    const [activeRoomName, setActiveRoomName] = useState('');
    const [activeRoomExpiry, setActiveRoomExpiry] = useState('');
    const [isHost, setIsHost] = useState(false);
    const [remotePeers, setRemotePeers] = useState([]);
    const [remoteStreams, setRemoteStreams] = useState({});
    const [pendingKnocks, setPendingKnocks] = useState([]);

    // Google Meet-style Pre-Join Preview modal state
    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewRoomMeta, setPreviewRoomMeta] = useState(null);
    const [previewStream, setPreviewStream] = useState(null);
    const [previewAudioOn, setPreviewAudioOn] = useState(true);
    const [previewVideoOn, setPreviewVideoOn] = useState(true);
    const [previewJoinState, setPreviewJoinState] = useState('ready'); // 'ready' | 'knocking' | 'waiting_for_host' | 'denied' | 'expired'
    const [previewJoinMessage, setPreviewJoinMessage] = useState('');
    const [previewCreating, setPreviewCreating] = useState(false);

    const [audioEnabled, setAudioEnabled] = useState(true);
    const [videoEnabled, setVideoEnabled] = useState(true);
    const [screenSharing, setScreenSharing] = useState(false);
    const [deafened, setDeafened] = useState(false);
    const [handRaised, setHandRaised] = useState(false);
    const [speaking, setSpeaking] = useState(false);
    const [chatVisible, setChatVisible] = useState(false);
    const [meetingSeconds, setMeetingSeconds] = useState(0);
    const [messages, setMessages] = useState([]);
    const [chatDraft, setChatDraft] = useState('');
    const [hasLocalVideoTrack, setHasLocalVideoTrack] = useState(false);

    // Sidebar state
    const [sessionGoal, setSessionGoal] = useState(() => localStorage.getItem(SESSION_GOAL_KEY) || '');
    const [checklist, setChecklist] = useState(() =>
        safeReadJson(CHECKLIST_KEY, { micReady: false, taskChosen: false, breakPlanned: false })
    );
    const [cameras, setCameras] = useState([]);
    const [aiCoachLoading, setAiCoachLoading] = useState(false);
    const [aiCoachResult, setAiCoachResult] = useState(null);
    const [mics, setMics] = useState([]);
    const [selectedCamera, setSelectedCamera] = useState('');
    const [selectedMic, setSelectedMic] = useState('');
    const [setupPanelOpen, setSetupPanelOpen] = useState(true);

    // Media & WebRTC refs
    const localStreamRef = useRef(null);
    const screenStreamRef = useRef(null);
    const previewStreamRef = useRef(null);
    const stageVideoRef = useRef(null);
    const audioContextRef = useRef(null);
    const speakingRafRef = useRef(null);
    const audioEnabledRef = useRef(true);
    const videoEnabledRef = useRef(true);
    const deafenedRef = useRef(false);
    const speakingRef = useRef(false);
    const peerConnsRef = useRef(new Map());
    const pendingCandidatesRef = useRef(new Map());
    const autoOpenedUrlRoomRef = useRef('');
    const previewOpenRef = useRef(false);
    const previewRoomMetaRef = useRef(null);
    const previewJoinStateRef = useRef('ready');
    const activeRoomIdRef = useRef('');
    const isHostRef = useRef(false);
    const finalizeJoinRef = useRef(null);

    useEffect(() => {
        voiceNotifyRef.current = { notifyEnabled, soundEnabled, userName };
    }, [notifyEnabled, soundEnabled, userName]);

    useEffect(() => {
        audioEnabledRef.current = audioEnabled;
    }, [audioEnabled]);

    useEffect(() => {
        videoEnabledRef.current = videoEnabled;
    }, [videoEnabled]);

    useEffect(() => {
        deafenedRef.current = deafened;
    }, [deafened]);

    useEffect(() => {
        previewOpenRef.current = previewOpen;
        previewRoomMetaRef.current = previewRoomMeta;
        previewJoinStateRef.current = previewJoinState;
    }, [previewOpen, previewRoomMeta, previewJoinState]);

    useEffect(() => {
        activeRoomIdRef.current = activeRoomId;
        isHostRef.current = isHost;
    }, [activeRoomId, isHost]);

    useEffect(() => {
        localStorage.setItem(SESSION_GOAL_KEY, sessionGoal);
    }, [sessionGoal]);

    useEffect(() => {
        safeWriteJson(CHECKLIST_KEY, checklist);
    }, [checklist]);

    useEffect(() => {
        safeWriteJson(PUBLIC_ROOMS_KEY, publicRooms);
    }, [publicRooms]);

    const refreshRoomsLists = useCallback(async () => {
        if (!isAuthenticated) return;
        const [pubRes, myRes] = await Promise.all([
            apiRequest('/rooms/public'),
            apiRequest('/rooms/my-rooms'),
        ]);
        if (pubRes.ok && Array.isArray(pubRes.data?.rooms)) {
            setPublicRooms(pubRes.data.rooms);
        }
        if (myRes.ok && Array.isArray(myRes.data?.rooms)) {
            setMyRooms(myRes.data.rooms);
        }
    }, [isAuthenticated]);

    // Hydrate public study rooms & host's own unexpired 3-day rooms from backend
    useEffect(() => {
        if (!isAuthenticated) return undefined;
        const t = window.setTimeout(() => refreshRoomsLists(), 0);
        return () => window.clearTimeout(t);
    }, [isAuthenticated, refreshRoomsLists]);

    // WebRTC peer helpers
    const closePeer = useCallback((socketId) => {
        const pc = peerConnsRef.current.get(socketId);
        if (pc) {
            try {
                pc.ontrack = null;
                pc.onicecandidate = null;
                pc.close();
            } catch {
                // Ignore
            }
            peerConnsRef.current.delete(socketId);
        }
        pendingCandidatesRef.current.delete(socketId);
        setRemotePeers((prev) => prev.filter((p) => p.socketId !== socketId));
        setRemoteStreams((prev) => {
            if (!prev[socketId]) return prev;
            const next = { ...prev };
            delete next[socketId];
            return next;
        });
    }, []);

    const closeAllPeers = useCallback(() => {
        for (const [sid, pc] of peerConnsRef.current.entries()) {
            try {
                pc.ontrack = null;
                pc.onicecandidate = null;
                pc.close();
            } catch {
                // Ignore
            }
            pendingCandidatesRef.current.delete(sid);
        }
        peerConnsRef.current.clear();
        setRemotePeers([]);
        setRemoteStreams({});
    }, []);

    const replaceVideoTrackInPeers = useCallback((nextVideoTrack) => {
        for (const pc of peerConnsRef.current.values()) {
            const videoSender = pc.getSenders?.().find((s) => s.track?.kind === 'video');
            if (videoSender && nextVideoTrack) {
                videoSender.replaceTrack(nextVideoTrack).catch(() => {});
            }
        }
    }, []);

    const createPeerConnection = useCallback((targetSocketId, roomCode) => {
        const existing = peerConnsRef.current.get(targetSocketId);
        if (existing) return existing;

        const pc = new RTCPeerConnection(getRtcConfig());
        peerConnsRef.current.set(targetSocketId, pc);

        // Attach local audio & active video/screen track
        const baseStream = localStreamRef.current;
        if (baseStream) {
            for (const track of baseStream.getAudioTracks()) {
                pc.addTrack(track, baseStream);
            }
            const activeVid =
                screenStreamRef.current?.getVideoTracks()?.[0] ||
                baseStream.getVideoTracks()?.[0];
            if (activeVid) {
                pc.addTrack(activeVid, screenStreamRef.current || baseStream);
            }
        }

        pc.onicecandidate = (e) => {
            if (e.candidate && roomSocketRef.current) {
                roomSocketRef.current.emit('webrtc:ice-candidate', {
                    targetSocketId,
                    candidate: e.candidate,
                    roomId: roomCode,
                });
            }
        };

        pc.ontrack = (e) => {
            const remoteStream = e.streams?.[0];
            if (remoteStream) {
                setRemoteStreams((prev) => ({
                    ...prev,
                    [targetSocketId]: remoteStream,
                }));
            }
        };

        pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
                closePeer(targetSocketId);
            }
        };

        return pc;
    }, [closePeer]);

    const flushPendingCandidates = useCallback(async (socketId, pc) => {
        const queued = pendingCandidatesRef.current.get(socketId);
        if (!queued?.length) return;
        pendingCandidatesRef.current.delete(socketId);
        for (const cand of queued) {
            try {
                await pc.addIceCandidate(new RTCIceCandidate(cand));
            } catch {
                // Ignore stale ICE candidate
            }
        }
    }, []);

    // Single persistent Socket.IO connection for Pre-Join Preview (knock/wait) + Active Room (WebRTC + Chat)
    useEffect(() => {
        const socket = io(API_BASE, {
            auth: (cb) => cb({ token: getAuthToken() || '' }),
            transports: ['websocket', 'polling'],
        });
        roomSocketRef.current = socket;

        // Re-sync room host/peer state automatically after any reconnect so host is never shown offline
        socket.on('connect', () => {
            const curRoom = activeRoomIdRef.current;
            if (curRoom) {
                socket.emit('studyroom:join', {
                    roomId: curRoom,
                    userName: voiceNotifyRef.current.userName || 'Student',
                    userId: '',
                    state: {
                        audioEnabled: audioEnabledRef.current && !deafenedRef.current,
                        videoEnabled: videoEnabledRef.current,
                    },
                });
            } else if (previewOpenRef.current && previewRoomMetaRef.current?.roomId && !previewRoomMetaRef.current.isHost) {
                socket.emit('studyroom:watch_wait', { roomId: previewRoomMetaRef.current.roomId });
            }
        });

        socket.on('studyroom:message', (incoming) => {
            if (!incoming?.id) return;
            const currentRoom = activeRoomIdRef.current;
            setMessages((prev) => {
                if (prev.some((m) => m.id === incoming.id)) return prev;
                const next = [...prev, incoming];
                if (currentRoom) safeWriteJson(`studyCafeVoiceMessages_${currentRoom}`, next);
                return next;
            });
            if (incoming.userName && incoming.userName !== voiceNotifyRef.current.userName) {
                if (voiceNotifyRef.current.notifyEnabled) {
                    addChatNotification({
                        id: `chat-${incoming.id}`,
                        title: `${incoming.userName}${currentRoom ? ` (${currentRoom})` : ''}`,
                        message: String(incoming.message || '').slice(0, 140),
                        roomId: currentRoom || '',
                    });
                }
                if (voiceNotifyRef.current.soundEnabled) playNotificationChime();
            }
        });

        socket.on('studyroom:peers', ({ peers }) => {
            if (!Array.isArray(peers)) return;
            setRemotePeers(peers);
        });

        socket.on('studyroom:peer_joined', async (peer) => {
            if (!peer?.socketId) return;
            setRemotePeers((prev) =>
                prev.some((p) => p.socketId === peer.socketId) ? prev : [...prev, peer]
            );
            // Existing peer deterministically creates the offer (prevents glare)
            const roomCode = activeRoomIdRef.current;
            if (!roomCode) return;
            try {
                const pc = createPeerConnection(peer.socketId, roomCode);
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                socket.emit('webrtc:offer', {
                    targetSocketId: peer.socketId,
                    offer,
                    roomId: roomCode,
                });
            } catch {
                // Ignore transient offer error
            }
        });

        socket.on('studyroom:peer_state', (updated) => {
            if (!updated?.socketId) return;
            setRemotePeers((prev) =>
                prev.map((p) => (p.socketId === updated.socketId ? { ...p, ...updated } : p))
            );
        });

        socket.on('studyroom:peer_left', ({ socketId }) => {
            closePeer(socketId);
        });

        socket.on('webrtc:offer', async ({ fromSocketId, offer, roomId }) => {
            if (!fromSocketId || !offer) return;
            try {
                const pc = createPeerConnection(fromSocketId, roomId || activeRoomIdRef.current);
                await pc.setRemoteDescription(new RTCSessionDescription(offer));
                await flushPendingCandidates(fromSocketId, pc);
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                socket.emit('webrtc:answer', {
                    targetSocketId: fromSocketId,
                    answer,
                    roomId: roomId || activeRoomIdRef.current,
                });
            } catch {
                // Ignore malformed offer
            }
        });

        socket.on('webrtc:answer', async ({ fromSocketId, answer }) => {
            const pc = peerConnsRef.current.get(fromSocketId);
            if (!pc || !answer) return;
            try {
                await pc.setRemoteDescription(new RTCSessionDescription(answer));
                await flushPendingCandidates(fromSocketId, pc);
            } catch {
                // Ignore stale answer
            }
        });

        socket.on('webrtc:ice-candidate', async ({ fromSocketId, candidate }) => {
            if (!fromSocketId || !candidate) return;
            const pc = peerConnsRef.current.get(fromSocketId);
            if (pc && pc.remoteDescription) {
                try {
                    await pc.addIceCandidate(new RTCIceCandidate(candidate));
                } catch {
                    // Ignore invalid candidate
                }
            } else {
                const arr = pendingCandidatesRef.current.get(fromSocketId) || [];
                arr.push(candidate);
                pendingCandidatesRef.current.set(fromSocketId, arr);
            }
        });

        socket.on('studyroom:knock_request', (knock) => {
            if (!knock?.socketId) return;
            if (voiceNotifyRef.current.notifyEnabled) {
                showToast(
                    'Someone wants to join',
                    `${knock.userName} is asking to enter your study room.`,
                    'info'
                );
            }
            if (voiceNotifyRef.current.soundEnabled) playNotificationChime();
        });

        socket.on('studyroom:knocks_update', ({ knocks }) => {
            setPendingKnocks(Array.isArray(knocks) ? knocks : []);
        });

        socket.on('studyroom:host_status', ({ hostOnline }) => {
            const meta = previewRoomMetaRef.current;
            if (previewOpenRef.current && meta) {
                setPreviewRoomMeta((prev) => (prev ? { ...prev, hostOnline } : prev));
                if (hostOnline && meta.isApproved && previewJoinStateRef.current === 'waiting_for_host') {
                    finalizeJoinRef.current?.(meta);
                } else if (hostOnline && !meta.isApproved && previewJoinStateRef.current === 'waiting_for_host') {
                    setPreviewJoinState('ready');
                    setPreviewJoinMessage('The host is here! Click Ask to join to enter.');
                } else if (!hostOnline && !meta.isHost) {
                    setPreviewJoinState('waiting_for_host');
                    setPreviewJoinMessage('Waiting for the host to start this room...');
                }
            } else if (!hostOnline && activeRoomIdRef.current && !isHostRef.current) {
                showToast('Host left', 'The host left the room. You can stay or leave anytime.', 'info');
            }
        });

        socket.on('studyroom:admitted', ({ roomId }) => {
            const meta = previewRoomMetaRef.current;
            if (meta && meta.roomId === roomId) {
                const approvedMeta = { ...meta, isApproved: true, hostOnline: true };
                setPreviewRoomMeta(approvedMeta);
                finalizeJoinRef.current?.(approvedMeta);
            }
        });

        socket.on('studyroom:denied', ({ message }) => {
            setPreviewJoinState('denied');
            setPreviewJoinMessage(message || 'The host declined your request to join.');
        });

        socket.on('studyroom:expired', ({ message }) => {
            setPreviewJoinState('expired');
            setPreviewJoinMessage(message || 'This invite link has expired (links last 3 days).');
        });

        socket.on('studyroom:kicked', ({ message }) => {
            closeAllPeers();
            stopMediaStream(localStreamRef.current);
            stopMediaStream(screenStreamRef.current);
            localStreamRef.current = null;
            screenStreamRef.current = null;
            setActiveRoomId('');
            setIsHost(false);
            setPendingKnocks([]);
            showToast('Removed', message || 'The host removed you from this room.', 'warning');
        });

        socket.on('studyroom:ended', ({ message }) => {
            closeAllPeers();
            stopMediaStream(localStreamRef.current);
            stopMediaStream(screenStreamRef.current);
            localStreamRef.current = null;
            screenStreamRef.current = null;
            setActiveRoomId('');
            setIsHost(false);
            setPendingKnocks([]);
            setPreviewOpen(false);
            showToast('Room ended', message || 'The host ended this study room.', 'info');
            refreshRoomsLists();
        });

        return () => {
            socket.disconnect();
            roomSocketRef.current = null;
            closeAllPeers();
        };
    }, [addChatNotification, closeAllPeers, closePeer, createPeerConnection, flushPendingCandidates, refreshRoomsLists, showToast]);

    // Broadcast mute / cam / screen / hand / speaking state to peers cleanly
    useEffect(() => {
        if (!activeRoomId || !roomSocketRef.current) return;
        roomSocketRef.current.emit('studyroom:peer_state', {
            roomId: activeRoomId,
            state: {
                audioEnabled: audioEnabled && !deafened,
                videoEnabled,
                screenSharing,
                handRaised,
                speaking,
            },
        });
    }, [activeRoomId, audioEnabled, deafened, videoEnabled, screenSharing, handRaised, speaking]);

    const populateDevices = useCallback(async () => {
        if (!navigator.mediaDevices?.enumerateDevices) return;
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            setCameras(devices.filter((d) => d.kind === 'videoinput'));
            setMics(devices.filter((d) => d.kind === 'audioinput'));
        } catch {
            // Device enumeration unavailable
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        if (!navigator.mediaDevices?.enumerateDevices) return undefined;
        navigator.mediaDevices
            .enumerateDevices()
            .then((devices) => {
                if (cancelled) return;
                setCameras(devices.filter((d) => d.kind === 'videoinput'));
                setMics(devices.filter((d) => d.kind === 'audioinput'));
            })
            .catch(() => {
                // Device enumeration unavailable
            });
        return () => {
            cancelled = true;
        };
    }, []);

    // Meeting timer
    useEffect(() => {
        if (!activeRoomId) return undefined;
        const id = window.setInterval(() => {
            setMeetingSeconds((prev) => prev + 1);
        }, 1000);
        return () => window.clearInterval(id);
    }, [activeRoomId]);

    const stopSpeakingDetector = useCallback(() => {
        if (speakingRafRef.current) {
            window.clearInterval(speakingRafRef.current);
            speakingRafRef.current = null;
        }
        if (audioContextRef.current) {
            audioContextRef.current.close?.().catch(() => {});
            audioContextRef.current = null;
        }
        speakingRef.current = false;
        setSpeaking(false);
    }, []);

    const startSpeakingDetector = useCallback(
        (stream) => {
            stopSpeakingDetector();
            if (!stream || !stream.getAudioTracks().length) return;
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                const ctx = new AudioCtx();
                audioContextRef.current = ctx;
                if (ctx.state === 'suspended') ctx.resume().catch(() => {});
                const analyser = ctx.createAnalyser();
                const source = ctx.createMediaStreamSource(stream);
                analyser.fftSize = 512;
                analyser.smoothingTimeConstant = 0.35;
                const buffer = new Uint8Array(analyser.fftSize);
                source.connect(analyser);

                let speakingFrames = 0;
                let quietFrames = 0;

                // Throttled to 10 Hz instead of 60 FPS rAF for zero CPU lag
                speakingRafRef.current = window.setInterval(() => {
                    analyser.getByteTimeDomainData(buffer);
                    let sumSquares = 0;
                    for (let i = 0; i < buffer.length; i += 1) {
                        const centered = (buffer[i] - 128) / 128;
                        sumSquares += centered * centered;
                    }
                    const rms = Math.sqrt(sumSquares / buffer.length);
                    const detected = rms > 0.018 && audioEnabledRef.current && !deafenedRef.current;

                    if (detected) {
                        speakingFrames += 1;
                        quietFrames = 0;
                    } else {
                        quietFrames += 1;
                        speakingFrames = 0;
                    }

                    if (speakingFrames >= 1 && !speakingRef.current) {
                        speakingRef.current = true;
                        setSpeaking(true);
                    } else if (quietFrames >= 3 && speakingRef.current) {
                        speakingRef.current = false;
                        setSpeaking(false);
                    }
                }, 100);
            } catch {
                // Ignore Web Audio API errors
            }
        },
        [stopSpeakingDetector]
    );

    const attachStageVideo = useCallback((stream, shouldShow) => {
        const videoEl = stageVideoRef.current;
        if (!videoEl) return;
        videoEl.srcObject = stream || null;
        const visible = Boolean(stream && stream.getVideoTracks().length && shouldShow);
        setHasLocalVideoTrack(visible);
    }, []);

    const acquireMediaStream = useCallback(
        async (camId = selectedCamera, micId = selectedMic) => {
            if (!navigator.mediaDevices?.getUserMedia) return null;
            try {
                const stream = await navigator.mediaDevices.getUserMedia(
                    buildMediaConstraints(camId, micId, true)
                );
                await populateDevices();
                return stream;
            } catch {
                try {
                    const audioOnly = await navigator.mediaDevices.getUserMedia(
                        buildMediaConstraints(camId, micId, false)
                    );
                    await populateDevices();
                    return audioOnly;
                } catch {
                    return null;
                }
            }
        },
        [selectedCamera, selectedMic, populateDevices]
    );

    const startLocalMedia = useCallback(
        async (camId = selectedCamera, micId = selectedMic) => {
            stopMediaStream(localStreamRef.current);
            localStreamRef.current = null;
            const stream = await acquireMediaStream(camId, micId);
            if (!stream) {
                setAudioEnabled(false);
                setVideoEnabled(false);
                setHasLocalVideoTrack(false);
                showToast(
                    'Chat mode',
                    'Camera and microphone are blocked. You can still stay in the room with chat.',
                    'warning'
                );
                return;
            }
            localStreamRef.current = stream;
            const hasVid = stream.getVideoTracks().length > 0;
            const wantAudio = audioEnabledRef.current;
            const wantVideo = hasVid && videoEnabledRef.current;
            stream.getAudioTracks().forEach((t) => {
                t.enabled = wantAudio && !deafenedRef.current;
            });
            stream.getVideoTracks().forEach((t) => {
                t.enabled = wantVideo;
            });
            setAudioEnabled(wantAudio);
            setVideoEnabled(wantVideo);
            startSpeakingDetector(stream);
            attachStageVideo(screenStreamRef.current || stream, screenSharing || wantVideo);
            if (!screenSharing && hasVid) {
                replaceVideoTrackInPeers(stream.getVideoTracks()[0]);
            }
        },
        [
            selectedCamera,
            selectedMic,
            acquireMediaStream,
            startSpeakingDetector,
            attachStageVideo,
            replaceVideoTrackInPeers,
            screenSharing,
            showToast,
        ]
    );

    // Sync active video element whenever activeRoomId or video/screen toggles change
    useEffect(() => {
        if (!activeRoomId) return;
        const stream = screenSharing && screenStreamRef.current ? screenStreamRef.current : localStreamRef.current;
        const shouldShow = screenSharing || videoEnabled;
        attachStageVideo(stream, shouldShow);
    }, [activeRoomId, screenSharing, videoEnabled, attachStageVideo]);

    // Cleanup streams on unmount
    useEffect(() => {
        return () => {
            stopSpeakingDetector();
            stopMediaStream(localStreamRef.current);
            stopMediaStream(screenStreamRef.current);
            stopMediaStream(previewStreamRef.current);
            closeAllPeers();
        };
    }, [stopSpeakingDetector, closeAllPeers]);

    const closePreviewModal = useCallback(() => {
        if (previewRoomMetaRef.current?.roomId && roomSocketRef.current && !activeRoomIdRef.current) {
            roomSocketRef.current.emit('studyroom:leave', previewRoomMetaRef.current.roomId);
        }
        stopMediaStream(previewStreamRef.current);
        previewStreamRef.current = null;
        setPreviewStream(null);
        setPreviewOpen(false);
        setPreviewRoomMeta(null);
        setPreviewJoinState('ready');
        setPreviewJoinMessage('');
        setPreviewCreating(false);
    }, []);

    const finalizeJoin = useCallback(
        async (meta, createMode = false) => {
            const cleanName = userName.trim() || 'Student';
            setUserName(cleanName);
            localStorage.setItem('voiceChatName', cleanName);

            let finalCode = meta.roomId;
            let finalRoomName = meta.roomName || `${cleanName}'s Study Room`;
            let finalExpiry = meta.expiresAt || '';
            let resolvedHost = Boolean(meta.isHost);
            let initialMessages = safeReadJson(`studyCafeVoiceMessages_${finalCode}`, [
                createWelcomeMessage(finalRoomName, finalCode),
            ]);

            if (isAuthenticated && !createMode) {
                const res = await apiRequest('/rooms', {
                    method: 'POST',
                    body: {
                        mode: 'join',
                        roomId: finalCode,
                        hostName: cleanName,
                    },
                });
                if (!res.ok) {
                    setPreviewJoinState(res.data?.expired ? 'expired' : 'ready');
                    setPreviewJoinMessage(res.error || 'Could not enter this room.');
                    return;
                }
                if (res.data?.status === 'knock_required') {
                    setPreviewJoinState('ready');
                    setPreviewJoinMessage('Click Ask to join so the host can admit you.');
                    return;
                }
                if (res.data?.status === 'waiting_for_host') {
                    setPreviewJoinState('waiting_for_host');
                    setPreviewJoinMessage('Waiting for the host to start this room...');
                    roomSocketRef.current?.emit('studyroom:watch_wait', { roomId: finalCode });
                    return;
                }
                if (res.data?.room) {
                    finalCode = res.data.room.roomId;
                    finalRoomName = res.data.room.roomName || finalRoomName;
                    finalExpiry = res.data.room.expiresAt || finalExpiry;
                    resolvedHost = Boolean(res.data.isHost);
                    if (Array.isArray(res.data.room.messages)) {
                        initialMessages = res.data.room.messages;
                    }
                }
            }

            // Seamlessly hand over the Preview modal's live stream (zero camera blink!)
            const handoffStream = previewStreamRef.current;
            previewStreamRef.current = null;
            setPreviewStream(null);
            setPreviewOpen(false);
            setPreviewRoomMeta(null);
            setPreviewJoinState('ready');
            setPreviewJoinMessage('');

            const wantAudio = previewAudioOn;
            const wantVideo = previewVideoOn;
            setAudioEnabled(wantAudio);
            setVideoEnabled(wantVideo);
            audioEnabledRef.current = wantAudio;
            videoEnabledRef.current = wantVideo;

            if (handoffStream) {
                localStreamRef.current = handoffStream;
                handoffStream.getAudioTracks().forEach((t) => {
                    t.enabled = wantAudio;
                });
                handoffStream.getVideoTracks().forEach((t) => {
                    t.enabled = wantVideo;
                });
                startSpeakingDetector(handoffStream);
            }

            setActiveRoomId(finalCode);
            setActiveRoomName(finalRoomName);
            setActiveRoomExpiry(finalExpiry);
            setIsHost(resolvedHost);
            setRoomInput(finalCode);
            setMeetingSeconds(0);
            setDeafened(false);
            setHandRaised(false);
            setScreenSharing(false);
            setPendingKnocks([]);
            setChatVisible(true);
            setSetupPanelOpen(false);
            setMessages(initialMessages);
            setSearchParams({ room: finalCode }, { replace: true });

            if (!handoffStream) {
                await startLocalMedia();
            }

            // Join the live WebRTC + Chat Socket.IO room
            roomSocketRef.current?.emit('studyroom:join', {
                roomId: finalCode,
                userName: cleanName,
                userId: user?.id || '',
                state: {
                    audioEnabled: wantAudio,
                    videoEnabled: wantVideo,
                    screenSharing: false,
                    handRaised: false,
                },
            });

            refreshRoomsLists();
            showToast(
                resolvedHost ? 'Room live' : 'Joined room',
                `${finalRoomName} · Code: ${finalCode}`,
                'success'
            );
        },
        [
            userName,
            user?.id,
            isAuthenticated,
            previewAudioOn,
            previewVideoOn,
            startSpeakingDetector,
            startLocalMedia,
            setSearchParams,
            refreshRoomsLists,
            showToast,
        ]
    );

    useEffect(() => {
        finalizeJoinRef.current = finalizeJoin;
    }, [finalizeJoin]);

    const openPreJoinPreview = useCallback(
        async (meta, isNewDraft = false) => {
            setPreviewRoomMeta(meta);
            setPreviewCreating(isNewDraft);
            setPreviewJoinState(
                meta.expired
                    ? 'expired'
                    : !meta.isHost && !meta.hostOnline
                      ? 'waiting_for_host'
                      : 'ready'
            );
            setPreviewJoinMessage('');
            setPreviewOpen(true);

            // Start live preview camera/mic
            stopMediaStream(previewStreamRef.current);
            const stream = await acquireMediaStream(selectedCamera, selectedMic);
            previewStreamRef.current = stream;
            setPreviewStream(stream);
            if (stream) {
                const hasVid = stream.getVideoTracks().length > 0;
                setPreviewAudioOn(true);
                setPreviewVideoOn(hasVid);
                stream.getAudioTracks().forEach((t) => {
                    t.enabled = true;
                });
                stream.getVideoTracks().forEach((t) => {
                    t.enabled = hasVid;
                });
            } else {
                setPreviewAudioOn(false);
                setPreviewVideoOn(false);
            }

            if (!isNewDraft && meta.roomId && !meta.isHost) {
                roomSocketRef.current?.emit('studyroom:watch_wait', { roomId: meta.roomId });
            }
        },
        [acquireMediaStream, selectedCamera, selectedMic]
    );

    const inspectAndOpenPreview = useCallback(
        async (code) => {
            const cleanCode = String(code || '').trim().toUpperCase();
            if (!cleanCode) return;
            if (!isAuthenticated) {
                showToast('Sign in required', 'Sign in to join live study rooms with others.', 'warning');
                return;
            }
            const res = await apiRequest(`/rooms/check/${encodeURIComponent(cleanCode)}`);
            if (!res.ok) {
                showToast(
                    res.data?.expired ? 'Link expired' : 'Room unavailable',
                    res.error || 'Could not find that room.',
                    'warning'
                );
                return;
            }
            await openPreJoinPreview(res.data.room, false);
        },
        [isAuthenticated, openPreJoinPreview, showToast]
    );

    // Auto-open Google Meet Pre-Join Preview when user arrives via /voice-chat?room=CODE invite link
    useEffect(() => {
        const urlRoom = (searchParams.get('room') || '').trim().toUpperCase();
        if (!urlRoom || activeRoomId || !isAuthenticated) return;
        if (autoOpenedUrlRoomRef.current === urlRoom) return;
        autoOpenedUrlRoomRef.current = urlRoom;
        const t = window.setTimeout(() => {
            inspectAndOpenPreview(urlRoom);
        }, 0);
        return () => window.clearTimeout(t);
    }, [searchParams, activeRoomId, isAuthenticated, inspectAndOpenPreview]);

    const handlePreviewPrimaryAction = async () => {
        if (!previewRoomMeta) return;
        if (previewCreating) {
            const cleanName = userName.trim() || 'Student';
            const finalRoomName = roomNameInput.trim() || `${cleanName}'s Study Room`;
            if (isAuthenticated) {
                const res = await apiRequest('/rooms', {
                    method: 'POST',
                    body: {
                        mode: 'create',
                        roomName: finalRoomName,
                        hostName: cleanName,
                        visibility,
                    },
                });
                if (!res.ok || !res.data?.room) {
                    showToast('Could not create room', res.error || 'Please try again.', 'warning');
                    return;
                }
                setPreviewCreating(false);
                await finalizeJoin(res.data.room, true);
                return;
            }
            setPreviewCreating(false);
            await finalizeJoin(
                {
                    roomId: generateRoomCode(),
                    roomName: finalRoomName,
                    isHost: true,
                    visibility,
                },
                true
            );
            return;
        }

        if (previewRoomMeta.isHost || (previewRoomMeta.isApproved && previewRoomMeta.hostOnline)) {
            await finalizeJoin(previewRoomMeta, false);
            return;
        }

        // First-time guest asks the host to join!
        setPreviewJoinState('knocking');
        setPreviewJoinMessage('Asking the host to let you in...');
        roomSocketRef.current?.emit('studyroom:knock', {
            roomId: previewRoomMeta.roomId,
            userName: userName.trim() || 'Guest',
        });
    };

    const handleTogglePreviewAudio = () => {
        setPreviewAudioOn((prev) => {
            const next = !prev;
            previewStreamRef.current?.getAudioTracks().forEach((t) => {
                t.enabled = next;
            });
            return next;
        });
    };

    const handleTogglePreviewVideo = () => {
        setPreviewVideoOn((prev) => {
            const next = !prev;
            previewStreamRef.current?.getVideoTracks().forEach((t) => {
                t.enabled = next;
            });
            return next;
        });
    };

    const handlePreviewCameraChange = async (camId) => {
        setSelectedCamera(camId);
        stopMediaStream(previewStreamRef.current);
        const s = await acquireMediaStream(camId, selectedMic);
        previewStreamRef.current = s;
        setPreviewStream(s);
    };

    const handlePreviewMicChange = async (micId) => {
        setSelectedMic(micId);
        stopMediaStream(previewStreamRef.current);
        const s = await acquireMediaStream(selectedCamera, micId);
        previewStreamRef.current = s;
        setPreviewStream(s);
    };

    const handleAdmitKnock = (knock) => {
        roomSocketRef.current?.emit('studyroom:admit', {
            roomId: activeRoomId,
            targetSocketId: knock.socketId,
            targetUserId: knock.userId,
        });
        setPendingKnocks((prev) => prev.filter((k) => k.socketId !== knock.socketId));
    };

    const handleDenyKnock = (knock) => {
        roomSocketRef.current?.emit('studyroom:deny', {
            roomId: activeRoomId,
            targetSocketId: knock.socketId,
        });
        setPendingKnocks((prev) => prev.filter((k) => k.socketId !== knock.socketId));
    };

    const handleKickPeer = (peer) => {
        if (!isHost || !peer?.socketId) return;
        roomSocketRef.current?.emit('studyroom:kick', {
            roomId: activeRoomId,
            targetSocketId: peer.socketId,
            targetUserId: peer.userId,
        });
        closePeer(peer.socketId);
        showToast('Removed', `${peer.userName} was removed from the room.`, 'info');
    };

    const handleStartOrJoin = async () => {
        const requested = roomInput.trim().toUpperCase();
        if (requested) {
            await inspectAndOpenPreview(requested);
            return;
        }
        const cleanName = userName.trim() || 'Student';
        await openPreJoinPreview(
            {
                roomId: 'NEW',
                roomName: roomNameInput.trim() || `${cleanName}'s Study Room`,
                hostName: cleanName,
                visibility,
                isHost: true,
                isApproved: true,
                hostOnline: true,
            },
            true
        );
    };

    const handleJoinPublic = async (code) => {
        setRoomInput(code);
        await inspectAndOpenPreview(code);
    };

    const handleToggleAudio = () => {
        const nextDeafened = deafened ? false : deafened;
        const nextAudio = !audioEnabled;
        setDeafened(nextDeafened);
        setAudioEnabled(nextAudio);
        if (localStreamRef.current) {
            localStreamRef.current.getAudioTracks().forEach((track) => {
                track.enabled = nextAudio && !nextDeafened;
            });
        }
        if (!nextAudio) setSpeaking(false);
    };

    const handleToggleVideo = () => {
        const nextVideo = !videoEnabled;
        setVideoEnabled(nextVideo);
        if (localStreamRef.current) {
            localStreamRef.current.getVideoTracks().forEach((track) => {
                track.enabled = nextVideo;
            });
        }
    };

    const handleStopScreenShare = useCallback(() => {
        stopMediaStream(screenStreamRef.current);
        screenStreamRef.current = null;
        setScreenSharing(false);
        const camTrack = localStreamRef.current?.getVideoTracks()?.[0];
        if (camTrack) replaceVideoTrackInPeers(camTrack);
    }, [replaceVideoTrackInPeers]);

    const handleToggleScreenShare = async () => {
        if (screenSharing) {
            handleStopScreenShare();
            return;
        }
        if (!navigator.mediaDevices?.getDisplayMedia) {
            showToast('Unsupported', 'Screen sharing is not supported in this browser.', 'warning');
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
            screenStreamRef.current = stream;
            const [track] = stream.getVideoTracks();
            if (track) {
                track.onended = () => handleStopScreenShare();
                replaceVideoTrackInPeers(track);
            }
            setScreenSharing(true);
            showToast('Screen sharing', 'Sharing your screen with the room.', 'success');
        } catch {
            // User cancelled screen picker
        }
    };

    const handleToggleDeafen = () => {
        const next = !deafened;
        setDeafened(next);
        if (localStreamRef.current) {
            localStreamRef.current.getAudioTracks().forEach((track) => {
                track.enabled = audioEnabled && !next;
            });
        }
        if (next) setSpeaking(false);
        showToast(next ? 'Deafened' : 'Undeafened', '', next ? 'info' : 'success');
    };

    const handleCopyInvite = () => {
        if (!activeRoomId) return;
        const inviteUrl = `${window.location.origin}/voice-chat?room=${encodeURIComponent(activeRoomId)}`;
        if (navigator.clipboard?.writeText) {
            navigator.clipboard
                .writeText(inviteUrl)
                .then(() => showToast('Invite copied', inviteUrl, 'success'))
                .catch(() => showToast('Room code', activeRoomId, 'info'));
        } else {
            showToast('Room code', activeRoomId, 'info');
        }
    };

    const handleLeaveRoom = (deletePublic = false) => {
        const leaving = activeRoomId;
        if (leaving && roomSocketRef.current) {
            if (deletePublic) {
                roomSocketRef.current.emit('studyroom:end', { roomId: leaving });
            } else {
                roomSocketRef.current.emit('studyroom:leave', leaving);
            }
        }
        closeAllPeers();
        stopSpeakingDetector();
        stopMediaStream(localStreamRef.current);
        stopMediaStream(screenStreamRef.current);
        localStreamRef.current = null;
        screenStreamRef.current = null;

        if (deletePublic && leaving) {
            setPublicRooms((prev) => prev.filter((r) => r.roomId !== leaving));
            setMyRooms((prev) => prev.filter((r) => r.roomId !== leaving));
            if (isAuthenticated) {
                apiRequest(`/rooms/${encodeURIComponent(leaving)}`, { method: 'DELETE' });
            }
        }

        setActiveRoomId('');
        setActiveRoomName('');
        setActiveRoomExpiry('');
        setIsHost(false);
        setPendingKnocks([]);
        setScreenSharing(false);
        setHandRaised(false);
        setChatVisible(false);
        setSetupPanelOpen(true);
        setHasLocalVideoTrack(false);
        setSearchParams({}, { replace: true });
        refreshRoomsLists();
    };

    const handleDeactivateRoomLink = async (room) => {
        if (!room?.roomId) return;
        const res = await apiRequest(`/rooms/${encodeURIComponent(room.roomId)}/deactivate`, {
            method: 'POST',
        });
        if (!res.ok) {
            showToast('Failed', res.error || 'Could not deactivate room link.', 'warning');
            return;
        }
        showToast('Link deactivated', `${room.roomName || room.roomId} is paused — you can reactivate it before it expires.`, 'info');
        refreshRoomsLists();
    };

    const handleReactivateRoomLink = async (room) => {
        if (!room?.roomId) return;
        const res = await apiRequest(`/rooms/${encodeURIComponent(room.roomId)}/reactivate`, {
            method: 'POST',
        });
        if (!res.ok) {
            showToast('Cannot reactivate', res.error || 'Room link may have expired.', 'warning');
            return;
        }
        showToast('Link reactivated', `${room.roomName || room.roomId} is active again!`, 'success');
        refreshRoomsLists();
    };

    const handlePermanentDeleteRoomLink = (room) => {
        if (!room?.roomId) return;
        openConfirm({
            title: 'Delete room link permanently?',
            message: `Delete "${room.roomName || room.roomId}" (${room.roomId}) forever? Anyone with this link will no longer be able to use it.`,
            confirmText: 'Delete permanently',
            danger: true,
            onConfirm: async () => {
                const res = await apiRequest(`/rooms/${encodeURIComponent(room.roomId)}?permanent=true`, {
                    method: 'DELETE',
                });
                if (!res.ok) {
                    showToast('Delete failed', res.error || 'Could not delete link.', 'warning');
                    return;
                }
                setPublicRooms((prev) => prev.filter((r) => r.roomId !== room.roomId));
                setMyRooms((prev) => prev.filter((r) => r.roomId !== room.roomId));
                showToast('Deleted', 'Room link permanently removed.', 'info');
            },
        });
    };

    const handleEndRoom = () => {
        if (!isHost) {
            showToast('Host only', 'Only the host can end this room.', 'warning');
            return;
        }
        openConfirm({
            title: 'End study room?',
            message: 'Close this room and remove it from the public rooms list?',
            confirmText: 'End room',
            danger: true,
            onConfirm: () => {
                handleLeaveRoom(true);
                showToast('Room ended', 'The room code can be reused anytime.', 'success');
            },
        });
    };

    const handleSendMessage = async () => {
        const text = chatDraft.trim();
        if (!text || !activeRoomId) return;
        const senderName = userName.trim() || 'Student';
        const nextMsg = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            userName: senderName,
            message: text,
            createdAt: new Date().toISOString(),
        };
        setMessages((prev) => {
            const next = [...prev, nextMsg];
            safeWriteJson(`studyCafeVoiceMessages_${activeRoomId}`, next);
            return next;
        });
        setChatDraft('');
        roomSocketRef.current?.emit('studyroom:message', {
            roomId: activeRoomId,
            message: nextMsg,
        });
        if (isAuthenticated) {
            await apiRequest(`/rooms/${encodeURIComponent(activeRoomId)}/messages`, {
                method: 'POST',
                body: { userName: senderName, message: text },
            });
        }
    };

    const handleCameraChange = (nextCam) => {
        setSelectedCamera(nextCam);
        if (activeRoomId) startLocalMedia(nextCam, selectedMic);
    };

    const handleMicChange = (nextMic) => {
        setSelectedMic(nextMic);
        if (activeRoomId) startLocalMedia(selectedCamera, nextMic);
    };

    const handleRunRoomCoach = async (mode) => {
        if (mode === 'agenda' && !sessionGoal.trim()) {
            showToast('Set an intention first', 'Type what you plan to study in Session intention.', 'warning');
            return;
        }
        setAiCoachLoading(true);
        const res = await apiRequest('/ai/room-coach', {
            method: 'POST',
            body: {
                mode,
                intention: sessionGoal.trim(),
                minutes: Math.max(25, Math.round(meetingSeconds / 60) || 50),
                messages,
            },
        });
        setAiCoachLoading(false);
        if (!res.ok || !Array.isArray(res.data?.bullets)) {
            showToast('AI Room Coach unavailable', res.error || 'Try again shortly.', 'warning');
            return;
        }
        setAiCoachResult(res.data);
    };

    const avatarHue = getAvatarHue(userName);

    return (
        <main className={`voice-chat-page${isAutumnTheme ? ' autumn-voice-bento' : ''}`}>
            <div style={{ padding: '0.85rem 1.35rem 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
                <div className="vc-mode-switch" role="tablist" aria-label="Voice & Community mode">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={hubView === 'room'}
                        className={hubView === 'room' ? 'active' : ''}
                        onClick={() => setHubView('room')}
                    >
                        <i className="fas fa-video" /> Live Study Room
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={hubView === 'community'}
                        className={hubView === 'community' ? 'active' : ''}
                        onClick={() => setHubView('community')}
                    >
                        <i className="fas fa-users" /> Servers, Friends &amp; DMs
                    </button>
                </div>
            </div>

            {hubView === 'community' ? (
                <div style={{ padding: '0 1.35rem 1.5rem' }}>
                    <CommunityHub
                        onJoinStudyRoom={(code) => {
                            setRoomInput(code);
                            setHubView('room');
                            inspectAndOpenPreview(code);
                        }}
                    />
                </div>
            ) : isAutumnTheme ? (
                    <div className="autumn-bento-root">
                        {/* Caramel Room Launch / Live Session Ribbon */}
                        <div className="autumn-tab-ribbon autumn-voice-ribbon" role="toolbar" aria-label="Study room controls">
                            {!activeRoomId ? (
                                <>
                                    <div className="autumn-ribbon-group autumn-voice-inputs">
                                        <input
                                            className="autumn-ribbon-input"
                                            value={userName}
                                            onChange={(e) => setUserName(e.target.value)}
                                            placeholder="Your name"
                                        />
                                        <input
                                            className="autumn-ribbon-input"
                                            value={roomNameInput}
                                            onChange={(e) => setRoomNameInput(e.target.value)}
                                            placeholder="Room name (for new room)"
                                        />
                                        <input
                                            className="autumn-ribbon-input code"
                                            value={roomInput}
                                            onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                                            placeholder="Join by code (optional)"
                                        />
                                        <button
                                            type="button"
                                            className={`autumn-ribbon-pill${visibility === 'public' ? ' active' : ''}`}
                                            onClick={() => setVisibility('public')}
                                        >
                                            <i className="fas fa-globe" /> Public
                                        </button>
                                        <button
                                            type="button"
                                            className={`autumn-ribbon-pill${visibility === 'private' ? ' active' : ''}`}
                                            onClick={() => setVisibility('private')}
                                        >
                                            <i className="fas fa-lock" /> Private
                                        </button>
                                    </div>
                                    <div className="autumn-ribbon-group">
                                        <button
                                            type="button"
                                            className="autumn-ribbon-pill"
                                            onClick={() =>
                                                updateSettings({
                                                    activityPresence: {
                                                        chatNotifications: !(activity.chatNotifications !== false),
                                                    },
                                                })
                                            }
                                            title="Toggle chat notifications"
                                        >
                                            <i className={`fas ${activity.chatNotifications !== false ? 'fa-bell' : 'fa-bell-slash'}`} />
                                        </button>
                                        <button type="button" className="autumn-ribbon-pill primary" onClick={handleStartOrJoin}>
                                            <i className="fas fa-video" /> {roomInput.trim() ? 'Join Room' : 'Create Room'}
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div className="autumn-ribbon-group">
                                        <span className="autumn-ribbon-stat">
                                            <CafeIcon name="mic" /> {activeRoomName || activeRoomId} ({activeRoomId}) · {remotePeers.length + 1} in room · {formatMeetingTimer(meetingSeconds)}
                                        </span>
                                        {activeRoomExpiry && (
                                            <span className="autumn-ribbon-stat" title="Invite link expires 3 days after creation">
                                                <i className="fas fa-hourglass-half" /> Valid until {new Date(activeRoomExpiry).toLocaleDateString()}
                                            </span>
                                        )}
                                        <button type="button" className="autumn-ribbon-pill" onClick={handleCopyInvite}>
                                            <i className="fas fa-link" /> Copy Invite Link
                                        </button>
                                        <button
                                            type="button"
                                            className="autumn-ribbon-pill"
                                            onClick={() => {
                                                const inviteUrl = `${window.location.origin}/voice-chat?room=${encodeURIComponent(activeRoomId)}`;
                                                setChatDraft((prev) => (prev ? `${prev} ${inviteUrl}` : inviteUrl));
                                                setAutumnVoiceTab('chat');
                                                showToast('Invite ready', 'Invite link pasted into chat box!', 'success');
                                            }}
                                            title="Paste clickable invite link into chat"
                                        >
                                            <i className="fas fa-share" /> Share in Chat
                                        </button>
                                    </div>
                                    <div className="autumn-ribbon-group">
                                        <button type="button" className="autumn-ribbon-pill danger" onClick={() => handleLeaveRoom(false)}>
                                            <i className="fas fa-phone-slash" /> Leave
                                        </button>
                                        {isHost && (
                                            <button type="button" className="autumn-ribbon-pill danger" onClick={handleEndRoom}>
                                                End Room
                                            </button>
                                        )}
                                    </div>
                                </>
                            )}
                        </div>

                        {/* BENTO MAIN SPLIT: Stage / Public Lobby (Left) | Tabbed Companion (Right) */}
                        <section className="autumn-voice-grid">
                            <div className="autumn-card autumn-leaf-corner-br">
                                {!activeRoomId ? (
                                    <>
                                        <div className="autumn-card-head">
                                            <h2 className="autumn-card-title">
                                                <i className="fas fa-globe autumn-cal-icon" />
                                                <span>Public Study Rooms</span>
                                            </h2>
                                            <span className="autumn-ribbon-stat">{publicRooms.length} live</span>
                                        </div>

                                        <div className="public-room-list" style={{ marginBottom: '0.85rem' }}>
                                            {publicRooms.length === 0 ? (
                                                <div className="autumn-empty-soft">
                                                    No public rooms live right now — create a room above to get a unique 3-day invite link!
                                                </div>
                                            ) : (
                                                publicRooms.map((room) => (
                                                    <div className="public-room-row" key={room.roomId}>
                                                        <span>
                                                            <strong>{room.roomName || room.roomId}</strong>
                                                            <small>
                                                                Code: {room.roomId} · Host: {room.hostName || 'Student'} ·{' '}
                                                                {room.hostOnline ? 'Host online' : 'Waiting for host'}
                                                            </small>
                                                        </span>
                                                        <button
                                                            type="button"
                                                            className="vc-btn primary"
                                                            onClick={() => handleJoinPublic(room.roomId)}
                                                        >
                                                            <i className="fas fa-door-open" /> {room.isHost ? 'Open' : 'Join'}
                                                        </button>
                                                    </div>
                                                ))
                                            )}
                                        </div>

                                        {myRooms.length > 0 && (
                                            <div style={{ marginBottom: '0.85rem' }}>
                                                <div className="autumn-card-head" style={{ marginBottom: '0.45rem' }}>
                                                    <h3 className="autumn-card-title" style={{ fontSize: '0.94rem' }}>
                                                        <i className="fas fa-crown autumn-cal-icon" />
                                                        <span>Your 3-Day Room Links</span>
                                                    </h3>
                                                </div>
                                                <div className="public-room-list">
                                                    {myRooms.map((room) => (
                                                        <div className="public-room-row" key={`my-${room.roomId}`}>
                                                            <span>
                                                                <strong>
                                                                    {room.roomName || room.roomId}{' '}
                                                                    <span
                                                                        className={`vc-room-status-pill${room.active ? ' is-active' : ' is-paused'}`}
                                                                    >
                                                                        {room.active ? 'Active' : 'Inactive'}
                                                                    </span>
                                                                </strong>
                                                                <small>
                                                                    {room.roomId} · {room.visibility} · {room.approvedCount || 0} approved · Exp {new Date(room.expiresAt).toLocaleDateString()}
                                                                </small>
                                                            </span>
                                                            <div className="vc-my-room-actions">
                                                                {room.active ? (
                                                                    <>
                                                                        <button
                                                                            type="button"
                                                                            className="vc-btn primary"
                                                                            onClick={() => handleJoinPublic(room.roomId)}
                                                                        >
                                                                            <i className="fas fa-video" /> Reopen
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            className="vc-btn"
                                                                            title="Copy invite link"
                                                                            onClick={() => {
                                                                                const url = `${window.location.origin}/voice-chat?room=${encodeURIComponent(room.roomId)}`;
                                                                                navigator.clipboard?.writeText(url).catch(() => {});
                                                                                showToast('Invite copied', url, 'success');
                                                                            }}
                                                                        >
                                                                            <i className="fas fa-link" />
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            className="vc-btn"
                                                                            title="Pause/deactivate link (can reopen within 3 days)"
                                                                            onClick={() => handleDeactivateRoomLink(room)}
                                                                        >
                                                                            <i className="fas fa-pause" /> Deactivate
                                                                        </button>
                                                                    </>
                                                                ) : (
                                                                    <button
                                                                        type="button"
                                                                        className="vc-btn primary"
                                                                        title="Reactivate this room link"
                                                                        onClick={() => handleReactivateRoomLink(room)}
                                                                    >
                                                                        <i className="fas fa-play" /> Reactivate
                                                                    </button>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    className="vc-btn danger"
                                                                    title="Delete room link permanently"
                                                                    onClick={() => handlePermanentDeleteRoomLink(room)}
                                                                >
                                                                    <i className="fas fa-trash" />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}

                                        <div className="autumn-tips-mini-grid">
                                            <div className="autumn-tip-mini">
                                                <strong><CafeIcon name="headphones" /> Body-Doubling Friendly</strong>
                                                <p>Mute your mic, drop one clear goal, and work calmly alongside peers.</p>
                                            </div>
                                            <div className="autumn-tip-mini">
                                                <strong><CafeIcon name="sparkles" /> AI Sprint Co-Host</strong>
                                                <p>Generate a 3-checkpoint agenda or session recap right in the side panel.</p>
                                            </div>
                                        </div>
                                    </>
                                ) : (
                                    <div className="active-room-shell">
                                        {isHost && pendingKnocks.length > 0 && (
                                            <div className="vc-knock-banner" role="alert">
                                                {pendingKnocks.map((knock) => (
                                                    <div className="vc-knock-row" key={knock.socketId}>
                                                        <strong>
                                                            <i className="fas fa-hand-paper" /> {knock.userName} wants to join this study room
                                                        </strong>
                                                        <div className="vc-knock-actions">
                                                            <button
                                                                type="button"
                                                                className="vc-btn primary"
                                                                onClick={() => handleAdmitKnock(knock)}
                                                            >
                                                                <i className="fas fa-check" /> Admit
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="vc-btn danger"
                                                                onClick={() => handleDenyKnock(knock)}
                                                            >
                                                                <i className="fas fa-times" /> Deny
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        <div className={`meeting-stage${remotePeers.length > 0 ? ' multi-peers' : ''}`}>
                                            <div
                                                className={`participant-card${speaking ? ' speaking' : ''}${screenSharing ? ' screen-sharing' : ''}${hasLocalVideoTrack ? ' video-on' : ''}`}
                                            >
                                                <video
                                                    ref={stageVideoRef}
                                                    className="participant-video"
                                                    autoPlay
                                                    muted
                                                    playsInline
                                                    hidden={!hasLocalVideoTrack}
                                                />
                                                <div
                                                    className="participant-avatar"
                                                    style={{ backgroundColor: `hsl(${avatarHue}, 58%, 52%)` }}
                                                >
                                                    {getInitials(userName)}
                                                </div>
                                                <div className="participant-name">
                                                    {userName} {isHost ? '(host) ' : ''}(you){screenSharing ? ' · sharing' : ''}
                                                </div>
                                                <div className="participant-status">
                                                    <i className={`fas ${audioEnabled && !deafened ? 'fa-microphone' : 'fa-microphone-slash'}`} />
                                                    <i className={`fas ${videoEnabled || screenSharing ? 'fa-video' : 'fa-video-slash'}`} />
                                                    {speaking && (
                                                        <div className="speaking-wave">
                                                            <span />
                                                            <span />
                                                            <span />
                                                        </div>
                                                    )}
                                                </div>
                                                {handRaised && (
                                                    <div className="hand-raised-badge">
                                                        <i className="fas fa-hand-paper" /> Hand raised
                                                    </div>
                                                )}
                                            </div>

                                            {remotePeers.map((peer) => (
                                                <RemoteParticipantTile
                                                    key={peer.socketId}
                                                    peer={peer}
                                                    stream={remoteStreams[peer.socketId]}
                                                    deafened={deafened}
                                                    canKick={isHost}
                                                    onKick={handleKickPeer}
                                                />
                                            ))}
                                        </div>

                                        <div className="controls" style={{ marginTop: '0.75rem' }}>
                                            <button type="button" className={`vc-btn${!audioEnabled || deafened ? ' muted' : ''}`} onClick={handleToggleAudio}>
                                                <i className={`fas ${audioEnabled && !deafened ? 'fa-microphone' : 'fa-microphone-slash'}`} />{' '}
                                                {audioEnabled && !deafened ? 'Mute' : 'Unmute'}
                                            </button>
                                            <button type="button" className={`vc-btn${!videoEnabled ? ' muted' : ''}`} onClick={handleToggleVideo}>
                                                <i className={`fas ${videoEnabled ? 'fa-video' : 'fa-video-slash'}`} />{' '}
                                                {videoEnabled ? 'Camera' : 'Cam Off'}
                                            </button>
                                            <button type="button" className={`vc-btn${screenSharing ? ' active' : ''}`} onClick={handleToggleScreenShare}>
                                                <i className="fas fa-display" /> {screenSharing ? 'Stop' : 'Share'}
                                            </button>
                                            <button type="button" className={`vc-btn${deafened ? ' deafened' : ''}`} onClick={handleToggleDeafen}>
                                                <i className="fas fa-ear-deaf" /> {deafened ? 'Undeafen' : 'Deafen'}
                                            </button>
                                            <button type="button" className={`vc-btn${handRaised ? ' active' : ''}`} onClick={() => setHandRaised((prev) => !prev)}>
                                                <i className="fas fa-hand-paper" /> Hand
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Tabbed Companion Card: AI Co-Host | Chat & People | Devices & Checklist */}
                            <div className="autumn-card autumn-leaf-dual">
                                <div className="autumn-pill-tabs">
                                    <button
                                        type="button"
                                        className={autumnVoiceTab === 'coach' ? 'active' : ''}
                                        onClick={() => setAutumnVoiceTab('coach')}
                                    >
                                        AI Co-Host
                                    </button>
                                    <button
                                        type="button"
                                        className={autumnVoiceTab === 'chat' ? 'active' : ''}
                                        onClick={() => setAutumnVoiceTab('chat')}
                                    >
                                        Chat ({messages.length})
                                    </button>
                                    <button
                                        type="button"
                                        className={autumnVoiceTab === 'setup' ? 'active' : ''}
                                        onClick={() => setAutumnVoiceTab('setup')}
                                    >
                                        Devices
                                    </button>
                                </div>

                                {autumnVoiceTab === 'coach' && (
                                    <div className="autumn-tab-body">
                                        <div className="autumn-compose-bar">
                                            <input
                                                value={sessionGoal}
                                                onChange={(e) => setSessionGoal(e.target.value)}
                                                placeholder="What are you studying this session?"
                                            />
                                            <button
                                                type="button"
                                                className="autumn-send-circle"
                                                disabled={aiCoachLoading}
                                                title="Generate AI Sprint Agenda"
                                                onClick={() => handleRunRoomCoach('agenda')}
                                            >
                                                <i className={`fas ${aiCoachLoading ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />
                                            </button>
                                        </div>
                                        {activeRoomId && (
                                            <button
                                                type="button"
                                                className="vc-btn vc-btn-compact"
                                                disabled={aiCoachLoading}
                                                onClick={() => handleRunRoomCoach('recap')}
                                            >
                                                <i className="fas fa-clipboard-check" /> Generate Session Recap
                                            </button>
                                        )}
                                        {aiCoachResult ? (
                                            <div className="vc-coach-card">
                                                <strong>{aiCoachResult.headline}</strong>
                                                <ul>
                                                    {aiCoachResult.bullets.map((b, idx) => (
                                                        <li key={idx}>{b}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                        ) : (
                                            <div className="autumn-empty-soft">
                                                Enter your session intention above and tap the sparkle button to build a 3-checkpoint focus agenda with breaks.
                                            </div>
                                        )}
                                    </div>
                                )}

                                {autumnVoiceTab === 'chat' && (
                                    <div className="autumn-tab-body">
                                        {!activeRoomId ? (
                                            <div className="autumn-empty-soft">
                                                Join or start a study room to chat quietly and see participants here.
                                            </div>
                                        ) : (
                                            <>
                                                <div className="vc-participants-list" style={{ marginBottom: '0.45rem' }}>
                                                    <div className="vc-participant-item">
                                                        <span>
                                                            <i className={`fas ${isHost ? 'fa-crown' : 'fa-user'}`} />{' '}
                                                            {userName} {isHost ? '(host) ' : ''}(you)
                                                        </span>
                                                    </div>
                                                    {remotePeers.map((peer) => (
                                                        <div className="vc-participant-item" key={peer.socketId}>
                                                            <span>
                                                                <i className={`fas ${peer.isHost ? 'fa-crown' : 'fa-user'}`} />{' '}
                                                                {peer.userName} {peer.isHost ? '(host)' : ''}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                                <div className="chat-messages" style={{ maxHeight: '190px' }}>
                                                    {messages.map((msg) => (
                                                        <div className="vc-chat-message" key={msg.id}>
                                                            <div className="vc-message-sender">{msg.userName}</div>
                                                            <div className="vc-message-text"><MessageWithLinks text={msg.message} onJoinInvite={handleJoinPublic} /></div>
                                                            <div className="vc-message-time">
                                                                {new Date(msg.createdAt).toLocaleTimeString([], {
                                                                    hour: '2-digit',
                                                                    minute: '2-digit',
                                                                })}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                                <div className="autumn-compose-bar">
                                                    <input
                                                        value={chatDraft}
                                                        onChange={(e) => setChatDraft(e.target.value)}
                                                        onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                                                        placeholder="Send a quiet message..."
                                                    />
                                                    <button type="button" className="autumn-send-circle" onClick={handleSendMessage}>
                                                        <i className="fas fa-paper-plane" />
                                                    </button>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                )}

                                {autumnVoiceTab === 'setup' && (
                                    <div className="autumn-tab-body">
                                        <div className="voice-device-grid">
                                            <label className="device-row">
                                                Camera
                                                <select className="vc-input" value={selectedCamera} onChange={(e) => handleCameraChange(e.target.value)}>
                                                    <option value="">Default camera</option>
                                                    {cameras.map((cam, idx) => (
                                                        <option key={cam.deviceId || idx} value={cam.deviceId}>
                                                            {cam.label || `Camera ${idx + 1}`}
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                            <label className="device-row">
                                                Microphone
                                                <select className="vc-input" value={selectedMic} onChange={(e) => handleMicChange(e.target.value)}>
                                                    <option value="">Default microphone</option>
                                                    {mics.map((mic, idx) => (
                                                        <option key={mic.deviceId || idx} value={mic.deviceId}>
                                                            {mic.label || `Microphone ${idx + 1}`}
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                        </div>

                                        <div className="autumn-checklist-box" style={{ marginTop: '0.3rem' }}>
                                            {[
                                                ['micReady', 'Mic / camera setup ready'],
                                                ['taskChosen', 'One clear task chosen'],
                                                ['breakPlanned', 'Break planned after sprint'],
                                            ].map(([key, label]) => (
                                                <div key={key} className={`autumn-check-row${checklist[key] ? ' completed' : ''}`}>
                                                    <button
                                                        type="button"
                                                        className={`autumn-round-check${checklist[key] ? ' checked' : ''}`}
                                                        onClick={() => setChecklist((prev) => ({ ...prev, [key]: !prev[key] }))}
                                                    >
                                                        {checklist[key] && <i className="fas fa-check" />}
                                                    </button>
                                                    <span className="autumn-check-text">{label}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </section>
                    </div>
                ) : (
                <div className="voice-main">
                    <div className="voice-col">
                        {!activeRoomId && (
                            <section className="shell-card voice-hero">
                                <h2>
                                    <i className="fas fa-video" /> Voice and video study room
                                </h2>
                                <p>
                                    Start a focused room, set one intention, and use mic, camera, screen
                                    share, or quiet chat when live accountability helps you stay with
                                    the work.
                                </p>
                                <div className="voice-room-tools">
                                    <div className="voice-tool">
                                        <i className="fas fa-user-group" />
                                        <strong>Study room</strong>
                                        <span>
                                            Start locally now; the room code stays in the link.
                                        </span>
                                    </div>
                                    <div className="voice-tool">
                                        <i className="fas fa-display" />
                                        <strong>Camera and screen</strong>
                                        <span>Use video, audio, chat, or screen preview.</span>
                                    </div>
                                </div>
                            </section>
                        )}

                        <section className={`shell-card${activeRoomId ? ' active-room-card' : ''}`}>
                            {!activeRoomId ? (
                                <div>
                                    <h2>
                                        <i className="fas fa-door-open" /> Join or create a room
                                    </h2>
                                    <div className="join-grid">
                                        <input
                                            className="vc-input"
                                            value={userName}
                                            onChange={(e) => setUserName(e.target.value)}
                                            placeholder="Your name"
                                        />
                                        <input
                                            className="vc-input"
                                            value={roomInput}
                                            onChange={(e) =>
                                                setRoomInput(e.target.value.toUpperCase())
                                            }
                                            placeholder="Room code, or leave blank"
                                        />
                                        <button
                                            type="button"
                                            className="vc-btn primary"
                                            onClick={handleStartOrJoin}
                                        >
                                            <i className="fas fa-video" /> Start
                                        </button>
                                    </div>

                                    <div className="room-type-grid">
                                        <label>
                                            <input
                                                type="radio"
                                                name="vc-room-visibility"
                                                value="public"
                                                checked={visibility === 'public'}
                                                onChange={() => setVisibility('public')}
                                            />
                                            Public room
                                        </label>
                                        <label>
                                            <input
                                                type="radio"
                                                name="vc-room-visibility"
                                                value="private"
                                                checked={visibility === 'private'}
                                                onChange={() => setVisibility('private')}
                                            />
                                            Private room
                                        </label>
                                    </div>

                                    <p className="server-status">
                                        Local frontend room ready. Create a public room or start a
                                        private code (ready to connect to MERN Socket.IO/WebRTC).
                                    </p>

                                    <h3 style={{ marginTop: '1.1rem' }}>
                                        <i className="fas fa-globe" /> Public rooms
                                    </h3>
                                    <div className="public-room-list">
                                        {publicRooms.length === 0 ? (
                                            <div className="public-room-row">
                                                <span>No public rooms live right now.</span>
                                            </div>
                                        ) : (
                                            publicRooms.map((room) => (
                                                <div className="public-room-row" key={room.roomId}>
                                                    <span>
                                                        <strong>{room.roomId}</strong>
                                                        <small>
                                                            Host: {room.hostName || 'Student'}
                                                        </small>
                                                    </span>
                                                    <button
                                                        type="button"
                                                        className="vc-btn"
                                                        onClick={() =>
                                                            handleJoinPublic(room.roomId)
                                                        }
                                                    >
                                                        <i className="fas fa-door-open" /> Join
                                                    </button>
                                                </div>
                                            ))
                                        )}
                                    </div>

                                    <div className="voice-lobby-etiquette">
                                        <div>
                                            <i className="fas fa-headphones" />
                                            <strong>Body-doubling friendly</strong>
                                            <span>Mute your mic, drop one goal, and work quietly together.</span>
                                        </div>
                                        <div>
                                            <i className="fas fa-wand-magic-sparkles" />
                                            <strong>AI Sprint Agenda</strong>
                                            <span>Turn your session intention into a 3-checkpoint focus plan on the right.</span>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="active-room-shell">
                                    <div className="active-room-header">
                                        <h2>
                                            Room {activeRoomId} &middot;{' '}
                                            {formatMeetingTimer(meetingSeconds)}
                                        </h2>
                                        <button
                                            type="button"
                                            className="vc-btn"
                                            onClick={handleCopyInvite}
                                        >
                                            <i className="fas fa-link" /> Copy invite
                                        </button>
                                    </div>

                                    <div className="meeting-stage">
                                        <div
                                            className={`participant-card${
                                                speaking ? ' speaking' : ''
                                            }${screenSharing ? ' screen-sharing' : ''}${
                                                hasLocalVideoTrack ? ' video-on' : ''
                                            }`}
                                        >
                                            <video
                                                ref={stageVideoRef}
                                                className="participant-video"
                                                autoPlay
                                                muted
                                                playsInline
                                                hidden={!hasLocalVideoTrack}
                                            />
                                            <div
                                                className="participant-avatar"
                                                style={{
                                                    backgroundColor: `hsl(${avatarHue}, 58%, 52%)`,
                                                }}
                                            >
                                                {getInitials(userName)}
                                            </div>
                                            <div className="participant-name">
                                                {userName} (you)
                                                {screenSharing ? ' · sharing' : ''}
                                            </div>
                                            <div className="participant-status">
                                                <i
                                                    className={`fas ${
                                                        audioEnabled && !deafened
                                                            ? 'fa-microphone'
                                                            : 'fa-microphone-slash'
                                                    }`}
                                                />
                                                <i
                                                    className={`fas ${
                                                        videoEnabled || screenSharing
                                                            ? 'fa-video'
                                                            : 'fa-video-slash'
                                                    }`}
                                                />
                                                {speaking && (
                                                    <div className="speaking-wave">
                                                        <span />
                                                        <span />
                                                        <span />
                                                    </div>
                                                )}
                                            </div>
                                            {handRaised && (
                                                <div className="hand-raised-badge">
                                                    <i className="fas fa-hand-paper" /> Hand raised
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="participants-grid">
                                        <div className="filmstrip-empty">
                                            <i className="fas fa-mug-hot" />
                                            <span>
                                                Share invite code <strong>{activeRoomId}</strong> —
                                                other study partners will appear in this filmstrip.
                                            </span>
                                        </div>
                                    </div>

                                    <div className="controls">
                                        <button
                                            type="button"
                                            className={`vc-btn${
                                                !audioEnabled || deafened ? ' muted' : ''
                                            }`}
                                            onClick={handleToggleAudio}
                                        >
                                            <i
                                                className={`fas ${
                                                    audioEnabled && !deafened
                                                        ? 'fa-microphone'
                                                        : 'fa-microphone-slash'
                                                }`}
                                            />{' '}
                                            {audioEnabled && !deafened ? 'Mute' : 'Unmute'}
                                        </button>
                                        <button
                                            type="button"
                                            className={`vc-btn${!videoEnabled ? ' muted' : ''}`}
                                            onClick={handleToggleVideo}
                                        >
                                            <i
                                                className={`fas ${
                                                    videoEnabled ? 'fa-video' : 'fa-video-slash'
                                                }`}
                                            />{' '}
                                            {videoEnabled ? 'Camera' : 'Camera off'}
                                        </button>
                                        <button
                                            type="button"
                                            className={`vc-btn${screenSharing ? ' active' : ''}`}
                                            onClick={handleToggleScreenShare}
                                        >
                                            <i className="fas fa-display" />{' '}
                                            {screenSharing ? 'Stop share' : 'Share screen'}
                                        </button>
                                        <button
                                            type="button"
                                            className={`vc-btn${deafened ? ' deafened' : ''}`}
                                            onClick={handleToggleDeafen}
                                        >
                                            <i className="fas fa-ear-deaf" />{' '}
                                            {deafened ? 'Undeafen' : 'Deafen'}
                                        </button>
                                        <button
                                            type="button"
                                            className={`vc-btn${handRaised ? ' active' : ''}`}
                                            onClick={() => setHandRaised((prev) => !prev)}
                                        >
                                            <i className="fas fa-hand-paper" /> Raise hand
                                        </button>
                                        <button
                                            type="button"
                                            className={`vc-btn${chatVisible ? ' active' : ''}`}
                                            onClick={() => setChatVisible((prev) => !prev)}
                                        >
                                            <i className="fas fa-comment" /> Chat
                                        </button>
                                        <button
                                            type="button"
                                            className="vc-btn danger"
                                            onClick={() => handleLeaveRoom(false)}
                                        >
                                            <i className="fas fa-phone-slash" /> Leave
                                        </button>
                                        {isHost && (
                                            <button
                                                type="button"
                                                className="vc-btn danger"
                                                onClick={handleEndRoom}
                                            >
                                                End room
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}
                        </section>
                    </div>

                    <aside className="voice-col">
                        <section className="shell-card voice-intention">
                            <h3>
                                <i className="fas fa-bullseye" /> Session intention &amp; AI Co-Host
                            </h3>
                            <input
                                className="vc-input"
                                value={sessionGoal}
                                onChange={(e) => setSessionGoal(e.target.value)}
                                placeholder="What are you studying this session?"
                            />
                            <div className="vc-coach-actions">
                                <button
                                    type="button"
                                    className="vc-btn vc-btn-compact primary"
                                    disabled={aiCoachLoading}
                                    onClick={() => handleRunRoomCoach('agenda')}
                                >
                                    <i className={`fas ${aiCoachLoading ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} />{' '}
                                    {aiCoachLoading ? 'Thinking...' : 'AI Sprint Agenda'}
                                </button>
                                {activeRoomId && (
                                    <button
                                        type="button"
                                        className="vc-btn vc-btn-compact"
                                        disabled={aiCoachLoading}
                                        onClick={() => handleRunRoomCoach('recap')}
                                    >
                                        <i className="fas fa-clipboard-check" /> Session Recap
                                    </button>
                                )}
                            </div>
                            {aiCoachResult && (
                                <div className="vc-coach-card">
                                    <strong>{aiCoachResult.headline}</strong>
                                    <ul>
                                        {aiCoachResult.bullets.map((b, idx) => (
                                            <li key={idx}>{b}</li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </section>

                        {activeRoomId && (
                            <section className="shell-card">
                                <h3>Participants (1)</h3>
                                <div className="vc-participants-list">
                                    <div className="vc-participant-item">
                                        <span>
                                            <i
                                                className={`fas ${
                                                    isHost ? 'fa-crown' : 'fa-user'
                                                }`}
                                            />
                                            {userName} {isHost ? '(host) ' : ''}(you)
                                        </span>
                                    </div>
                                </div>

                                {chatVisible && (
                                    <div className="vc-chat">
                                        <h3>Chat</h3>
                                        <div className="chat-messages">
                                            {messages.map((msg) => (
                                                <div className="vc-chat-message" key={msg.id}>
                                                    <div className="vc-message-sender">
                                                        {msg.userName}
                                                    </div>
                                                    <div className="vc-message-text"><MessageWithLinks text={msg.message} onJoinInvite={handleJoinPublic} /></div>
                                                    <div className="vc-message-time">
                                                        {new Date(msg.createdAt).toLocaleTimeString(
                                                            [],
                                                            {
                                                                hour: '2-digit',
                                                                minute: '2-digit',
                                                            }
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                        <div className="vc-chat-input-row">
                                            <input
                                                className="vc-input"
                                                value={chatDraft}
                                                onChange={(e) => setChatDraft(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') handleSendMessage();
                                                }}
                                                placeholder="Message"
                                            />
                                            <button
                                                type="button"
                                                className="vc-btn"
                                                onClick={handleSendMessage}
                                            >
                                                Send
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </section>
                        )}

                        <section className="shell-card">
                            <div className="voice-setup-head">
                                <h3>
                                    <i className="fas fa-sliders" /> Audio, Video &amp; Checklist
                                </h3>
                                <button
                                    type="button"
                                    className="vc-btn vc-btn-compact"
                                    onClick={() => setSetupPanelOpen((prev) => !prev)}
                                >
                                    <i className={`fas ${setupPanelOpen ? 'fa-chevron-up' : 'fa-chevron-down'}`} />{' '}
                                    {setupPanelOpen ? 'Hide' : 'Setup'}
                                </button>
                            </div>

                            {setupPanelOpen && (
                                <>
                                    <div className="voice-device-grid">
                                        <label className="device-row">
                                            Camera
                                            <select
                                                className="vc-input"
                                                value={selectedCamera}
                                                onChange={(e) => handleCameraChange(e.target.value)}
                                            >
                                                <option value="">Default camera</option>
                                                {cameras.map((cam, idx) => (
                                                    <option key={cam.deviceId || idx} value={cam.deviceId}>
                                                        {cam.label || `Camera ${idx + 1}`}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                        <label className="device-row">
                                            Microphone
                                            <select
                                                className="vc-input"
                                                value={selectedMic}
                                                onChange={(e) => handleMicChange(e.target.value)}
                                            >
                                                <option value="">Default microphone</option>
                                                {mics.map((mic, idx) => (
                                                    <option key={mic.deviceId || idx} value={mic.deviceId}>
                                                        {mic.label || `Microphone ${idx + 1}`}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                    </div>

                                    <div className="voice-checklist">
                                        <label>
                                            <input
                                                type="checkbox"
                                                checked={Boolean(checklist.micReady)}
                                                onChange={(e) =>
                                                    setChecklist((prev) => ({
                                                        ...prev,
                                                        micReady: e.target.checked,
                                                    }))
                                                }
                                            />
                                            Mic/check setup ready
                                        </label>
                                        <label>
                                            <input
                                                type="checkbox"
                                                checked={Boolean(checklist.taskChosen)}
                                                onChange={(e) =>
                                                    setChecklist((prev) => ({
                                                        ...prev,
                                                        taskChosen: e.target.checked,
                                                    }))
                                                }
                                            />
                                            One clear task chosen
                                        </label>
                                        <label>
                                            <input
                                                type="checkbox"
                                                checked={Boolean(checklist.breakPlanned)}
                                                onChange={(e) =>
                                                    setChecklist((prev) => ({
                                                        ...prev,
                                                        breakPlanned: e.target.checked,
                                                    }))
                                                }
                                            />
                                            Break after this session
                                        </label>
                                    </div>

                                    <p className="voice-note" style={{ marginTop: '0.6rem' }}>
                                        Devices and pre-study checklist auto-collapse once you join a room.
                                    </p>
                                </>
                            )}
                        </section>
                    </aside>
                </div>
                )}
            <PreJoinPreviewModal
                open={previewOpen}
                roomMeta={previewRoomMeta}
                userName={userName}
                previewStream={previewStream}
                audioEnabled={previewAudioOn}
                videoEnabled={previewVideoOn}
                onToggleAudio={handleTogglePreviewAudio}
                onToggleVideo={handleTogglePreviewVideo}
                cameras={cameras}
                mics={mics}
                selectedCamera={selectedCamera}
                selectedMic={selectedMic}
                onCameraChange={handlePreviewCameraChange}
                onMicChange={handlePreviewMicChange}
                joinState={previewJoinState}
                joinMessage={previewJoinMessage}
                onPrimaryAction={handlePreviewPrimaryAction}
                onCancel={closePreviewModal}
            />
        </main>
    );
}
