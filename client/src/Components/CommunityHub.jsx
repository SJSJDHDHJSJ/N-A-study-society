import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { io } from 'socket.io-client';
import { API_BASE, apiRequest, getAuthToken } from '../config/api';
import { useCafe } from '../context/useCafe';
import {
    getStatusMeta,
    playNotificationChime,
    renderMessageWithLinks,
    STATUS_OPTIONS,
} from '../utils/chatHelpers';
import './CommunityHub.css';

function initials(name) {
    return (
        String(name || 'S')
            .split(/\s+/)
            .map((w) => w[0])
            .join('')
            .toUpperCase()
            .slice(0, 2) || 'S'
    );
}

export default function CommunityHub({ onJoinStudyRoom }) {
    const { isAuthenticated, user, profile, settings, updateSettings, showToast } = useCafe();
    const myName = profile?.displayName || profile?.username || user?.displayName || 'Student';
    const activity = settings?.activityPresence || {};
    const myStatus = activity.status || 'online';
    const shareStatus = activity.showStudyStatus !== false && activity.visibility !== 'private';
    const notifyEnabled = activity.chatNotifications !== false && myStatus !== 'dnd';
    const soundEnabled = activity.notificationSound !== false && myStatus !== 'dnd';
    const notifyRef = useRef({ notifyEnabled, soundEnabled, meId: '' });

    const socketRef = useRef(null);
    const msgStreamRef = useRef(null);
    const typingTimerRef = useRef(null);

    const [loading, setLoading] = useState(false);
    const [meId, setMeId] = useState('');
    const [friends, setFriends] = useState([]);
    const [incomingRequests, setIncomingRequests] = useState([]);
    const [outgoingRequests, setOutgoingRequests] = useState([]);
    const [myServers, setMyServers] = useState([]);
    const [publicServers, setPublicServers] = useState([]);
    const [conversations, setConversations] = useState([]);
    const [onlineIds, setOnlineIds] = useState([]);
    const [userStatuses, setUserStatuses] = useState({});

    // Navigation state: 'home' (Friends/DMs/Groups) | 'discover' (Public Servers) | server.id
    const [activeRail, setActiveRail] = useState('home');
    const [activeScope, setActiveScope] = useState(null); // { key, type: 'channel'|'dm'|'group', title, topic }
    const [messages, setMessages] = useState([]);
    const [draft, setDraft] = useState('');
    const [typingUsers, setTypingUsers] = useState({});

    // Inline inputs & modals
    const [friendInput, setFriendInput] = useState('');
    const [inviteUserInput, setInviteUserInput] = useState('');
    const [serverModalOpen, setServerModalOpen] = useState(false);
    const [serverName, setServerName] = useState('');
    const [serverDesc, setServerDesc] = useState('');
    const [serverPublic, setServerPublic] = useState(true);
    const [joinCodeInput, setJoinCodeInput] = useState('');
    const [channelModalOpen, setChannelModalOpen] = useState(false);
    const [channelName, setChannelName] = useState('');
    const [channelType, setChannelType] = useState('text');
    const [groupModalOpen, setGroupModalOpen] = useState(false);
    const [groupName, setGroupName] = useState('');
    const [groupMemberIds, setGroupMemberIds] = useState([]);

    useEffect(() => {
        notifyRef.current = { notifyEnabled, soundEnabled, meId };
    }, [notifyEnabled, soundEnabled, meId]);

    const loadBootstrap = useCallback(async () => {
        if (!isAuthenticated) return;
        setLoading(true);
        const res = await apiRequest('/community/bootstrap');
        setLoading(false);
        if (!res.ok || !res.data) return;
        setMeId(res.data.meId || '');
        setFriends(res.data.friends || []);
        setIncomingRequests(res.data.incomingRequests || []);
        setOutgoingRequests(res.data.outgoingRequests || []);
        setMyServers(res.data.myServers || []);
        setPublicServers(res.data.publicServers || []);
        setConversations(res.data.conversations || []);
        setOnlineIds(res.data.onlineUserIds || []);
        setUserStatuses(res.data.userStatuses || {});
    }, [isAuthenticated]);

    useEffect(() => {
        if (!isAuthenticated) return undefined;
        const t = window.setTimeout(() => loadBootstrap(), 0);
        return () => window.clearTimeout(t);
    }, [isAuthenticated, loadBootstrap]);

    // Connect Socket.IO with JWT
    useEffect(() => {
        if (!isAuthenticated) return undefined;
        const token = getAuthToken();
        const socket = io(API_BASE, {
            auth: { token },
            transports: ['websocket', 'polling'],
        });
        socketRef.current = socket;

        socket.on('presence:update', ({ onlineUserIds, statuses }) => {
            if (Array.isArray(onlineUserIds)) setOnlineIds(onlineUserIds);
            if (statuses && typeof statuses === 'object') setUserStatuses(statuses);
        });
        socket.on('community:refresh', () => {
            loadBootstrap();
        });
        socket.on('community:friend_request', ({ fromUsername }) => {
            if (notifyRef.current.notifyEnabled) {
                showToast('Friend request', `@${fromUsername} sent you a friend request.`, 'info');
            }
            if (notifyRef.current.soundEnabled) playNotificationChime();
            loadBootstrap();
        });
        socket.on('community:server_invite', ({ serverName: sName }) => {
            if (notifyRef.current.notifyEnabled) {
                showToast('Server invite', `You were added to ${sName}!`, 'success');
            }
            if (notifyRef.current.soundEnabled) playNotificationChime();
            loadBootstrap();
        });
        socket.on('chat:message', (msg) => {
            setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
            if (msg.senderId && msg.senderId !== notifyRef.current.meId) {
                if (notifyRef.current.notifyEnabled) {
                    showToast(
                        msg.senderName || 'New message',
                        String(msg.content || '').slice(0, 90),
                        'info'
                    );
                }
                if (notifyRef.current.soundEnabled) playNotificationChime();
            }
        });
        socket.on('typing:update', ({ scopeKey, isTyping, name, userId }) => {
            setTypingUsers((prev) => {
                const next = { ...prev };
                if (!isTyping) {
                    delete next[`${scopeKey}:${userId}`];
                } else {
                    next[`${scopeKey}:${userId}`] = name;
                }
                return next;
            });
        });

        return () => {
            socket.disconnect();
            socketRef.current = null;
        };
    }, [isAuthenticated, loadBootstrap, showToast]);

    // Broadcast live user status & activity sharing whenever settings change
    useEffect(() => {
        if (!isAuthenticated || !socketRef.current) return;
        const activityLabel =
            activity.showVoiceRoom !== false && activeScope?.type === 'channel'
                ? `In ${activeScope.title}`
                : '';
        socketRef.current.emit('presence:set', {
            status: myStatus,
            shareStatus,
            activity: activityLabel,
        });
    }, [isAuthenticated, myStatus, shareStatus, activity.showVoiceRoom, activeScope?.type, activeScope?.title]);

    // Join active Socket.IO room & load message history
    useEffect(() => {
        const scopeKey = activeScope?.key;
        if (!scopeKey || !isAuthenticated) return undefined;
        const socket = socketRef.current;
        if (socket) socket.emit('scope:join', scopeKey);

        let cancelled = false;
        apiRequest(`/community/messages/${encodeURIComponent(scopeKey)}`).then((res) => {
            if (!cancelled && res.ok && Array.isArray(res.data?.messages)) {
                setMessages(res.data.messages);
            }
        });
        return () => {
            cancelled = true;
            if (socket) socket.emit('scope:leave', scopeKey);
        };
    }, [activeScope?.key, isAuthenticated]);

    useEffect(() => {
        const el = msgStreamRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [messages]);

    if (!isAuthenticated) {
        return (
            <div className="comm-hub-guest">
                <i className="fas fa-users" style={{ fontSize: '2rem', opacity: 0.7 }} />
                <h3 style={{ margin: 0 }}>Study Servers, Friends &amp; DMs</h3>
                <p style={{ margin: 0, maxWidth: 420, fontSize: '0.88rem' }}>
                    Sign in with your Study Cafe account to add friends by username, create private
                    or public study servers with channels, start group chats, and message in real
                    time with Socket.IO.
                </p>
            </div>
        );
    }

    const activeServer = myServers.find((s) => s.id === activeRail) || null;
    const isOnline = (id) => onlineIds.includes(String(id));
    const getUserStatusInfo = (id) => {
        const entry = userStatuses[String(id)];
        const statusKey = entry?.status || (isOnline(id) ? 'online' : 'offline');
        return { ...getStatusMeta(statusKey), activity: entry?.activity || '' };
    };

    const activeTypingNames = activeScope?.key
        ? Object.entries(typingUsers)
              .filter(([k]) => k.startsWith(`${activeScope.key}:`))
              .map(([, name]) => name)
        : [];

    const handleSendFriendRequest = async (e) => {
        e.preventDefault();
        if (!friendInput.trim()) return;
        const res = await apiRequest('/community/friends/request', {
            method: 'POST',
            body: { username: friendInput.trim() },
        });
        if (!res.ok) {
            showToast('Could not add friend', res.error, 'warning');
            return;
        }
        setFriendInput('');
        showToast('Request sent', res.data?.message || 'Friend request sent.', 'success');
        loadBootstrap();
    };

    const handleRespondRequest = async (requestId, action) => {
        const res = await apiRequest('/community/friends/respond', {
            method: 'POST',
            body: { requestId, action },
        });
        if (res.ok) {
            showToast('Updated', res.data?.message || '', 'success');
            loadBootstrap();
        }
    };

    const handleOpenDm = async (friend) => {
        const res = await apiRequest('/community/conversations/dm', {
            method: 'POST',
            body: { friendId: friend.id },
        });
        if (!res.ok || !res.data?.conversation) return;
        const conv = res.data.conversation;
        setActiveRail('home');
        setActiveScope({
            key: `conv:${conv.id}`,
            type: 'dm',
            title: conv.name,
            topic: `@${friend.username}`,
        });
        loadBootstrap();
    };

    const handleCreateServer = async (e) => {
        e.preventDefault();
        if (!serverName.trim()) return;
        const res = await apiRequest('/community/servers', {
            method: 'POST',
            body: { name: serverName.trim(), description: serverDesc.trim(), isPublic: serverPublic },
        });
        if (!res.ok || !res.data?.server) {
            showToast('Failed', res.error || 'Could not create server.', 'warning');
            return;
        }
        const srv = res.data.server;
        setServerModalOpen(false);
        setServerName('');
        setServerDesc('');
        await loadBootstrap();
        setActiveRail(srv.id);
        const firstCh = srv.channels?.[0];
        if (firstCh) {
            setActiveScope({
                key: `server:${srv.id}:${firstCh.id}`,
                type: 'channel',
                title: `#${firstCh.name}`,
                topic: firstCh.topic || '',
            });
        }
        showToast('Server created!', `Invite code: ${srv.inviteCode}`, 'success');
    };

    const handleJoinServer = async ({ serverId, inviteCode }) => {
        const res = await apiRequest('/community/servers/join', {
            method: 'POST',
            body: { serverId, inviteCode },
        });
        if (!res.ok || !res.data?.server) {
            showToast('Could not join', res.error || 'Invalid invite code.', 'warning');
            return;
        }
        const srv = res.data.server;
        setJoinCodeInput('');
        setServerModalOpen(false);
        await loadBootstrap();
        setActiveRail(srv.id);
        const firstCh = srv.channels?.[0];
        if (firstCh) {
            setActiveScope({
                key: `server:${srv.id}:${firstCh.id}`,
                type: 'channel',
                title: `#${firstCh.name}`,
                topic: firstCh.topic || '',
            });
        }
        showToast('Joined!', srv.name, 'success');
    };

    const handleCreateChannel = async (e) => {
        e.preventDefault();
        if (!activeServer || !channelName.trim()) return;
        const res = await apiRequest(`/community/servers/${activeServer.id}/channels`, {
            method: 'POST',
            body: { name: channelName.trim(), type: channelType },
        });
        if (!res.ok) {
            showToast('Failed', res.error, 'warning');
            return;
        }
        setChannelName('');
        setChannelModalOpen(false);
        loadBootstrap();
        showToast('Channel created', res.data?.channel?.name || '', 'success');
    };

    const handleInviteToServer = async (e) => {
        e.preventDefault();
        if (!activeServer || !inviteUserInput.trim()) return;
        const res = await apiRequest(`/community/servers/${activeServer.id}/invite`, {
            method: 'POST',
            body: { username: inviteUserInput.trim() },
        });
        if (!res.ok) {
            showToast('Invite failed', res.error, 'warning');
            return;
        }
        setInviteUserInput('');
        showToast('Invited!', res.data?.message || '', 'success');
    };

    const handleCreateGroup = async (e) => {
        e.preventDefault();
        if (!groupName.trim() || groupMemberIds.length === 0) {
            showToast('Pick friends', 'Enter a group name and select at least one friend.', 'warning');
            return;
        }
        const res = await apiRequest('/community/conversations/group', {
            method: 'POST',
            body: { name: groupName.trim(), memberIds: groupMemberIds },
        });
        if (!res.ok || !res.data?.conversation) {
            showToast('Failed', res.error, 'warning');
            return;
        }
        const conv = res.data.conversation;
        setGroupModalOpen(false);
        setGroupName('');
        setGroupMemberIds([]);
        await loadBootstrap();
        setActiveRail('home');
        setActiveScope({
            key: `conv:${conv.id}`,
            type: 'group',
            title: conv.name,
            topic: 'Group chat',
        });
    };

    const handleSendMessage = async (e) => {
        e.preventDefault();
        const content = draft.trim();
        if (!content || !activeScope?.key) return;
        setDraft('');
        socketRef.current?.emit('typing:update', {
            scopeKey: activeScope.key,
            isTyping: false,
            name: myName,
        });
        const res = await apiRequest('/community/messages', {
            method: 'POST',
            body: { scopeKey: activeScope.key, content },
        });
        if (res.ok && res.data?.message) {
            setMessages((prev) =>
                prev.some((m) => m.id === res.data.message.id) ? prev : [...prev, res.data.message]
            );
        }
    };

    const handleDraftChange = (val) => {
        setDraft(val);
        if (!activeScope?.key || !socketRef.current) return;
        socketRef.current.emit('typing:update', {
            scopeKey: activeScope.key,
            isTyping: Boolean(val.trim()),
            name: myName,
        });
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = window.setTimeout(() => {
            socketRef.current?.emit('typing:update', {
                scopeKey: activeScope.key,
                isTyping: false,
                name: myName,
            });
        }, 1800);
    };

    const dmConvs = conversations.filter((c) => c.type === 'dm');
    const groupConvs = conversations.filter((c) => c.type === 'group');

    return (
        <div className="comm-hub-shell">
            {/* LEFT SERVER RAIL */}
            <aside className="comm-server-rail" aria-label="Servers">
                <button
                    type="button"
                    className={`comm-rail-btn${activeRail === 'home' ? ' active' : ''}`}
                    onClick={() => setActiveRail('home')}
                    title="Friends, DMs & Groups"
                >
                    <i className="fas fa-comments" />
                </button>
                <button
                    type="button"
                    className={`comm-rail-btn${activeRail === 'discover' ? ' active' : ''}`}
                    onClick={() => setActiveRail('discover')}
                    title="Discover Public Study Servers"
                >
                    <i className="fas fa-compass" />
                </button>
                <div className="comm-rail-divider" />
                {myServers.map((srv) => (
                    <button
                        key={srv.id}
                        type="button"
                        className={`comm-rail-btn${activeRail === srv.id ? ' active' : ''}`}
                        onClick={() => {
                            setActiveRail(srv.id);
                            socketRef.current?.emit('server:join_room', srv.id);
                            const ch = srv.channels?.find((c) => c.type === 'text') || srv.channels?.[0];
                            if (ch) {
                                setActiveScope({
                                    key: `server:${srv.id}:${ch.id}`,
                                    type: 'channel',
                                    title: `#${ch.name}`,
                                    topic: ch.topic || '',
                                });
                            }
                        }}
                        title={`${srv.name}${srv.isPublic ? ' (Public)' : ' (Private)'}`}
                    >
                        {srv.iconText}
                    </button>
                ))}
                <button
                    type="button"
                    className="comm-rail-btn add-btn"
                    onClick={() => setServerModalOpen(true)}
                    title="Create or join a study server"
                >
                    <i className="fas fa-plus" />
                </button>
            </aside>

            {/* MIDDLE SIDEBAR */}
            <aside className="comm-side-panel">
                {activeRail === 'home' || activeRail === 'discover' ? (
                    <>
                        <div className="comm-side-head">
                            <h3>Friends &amp; DMs</h3>
                            <span className="comm-badge-pill">{onlineIds.length} online</span>
                        </div>

                        <div className="comm-status-bar">
                            <span
                                className="comm-status-dot"
                                style={{ background: getStatusMeta(myStatus).color }}
                                title={getStatusMeta(myStatus).label}
                            />
                            <select
                                className="comm-status-select"
                                value={myStatus}
                                onChange={(e) =>
                                    updateSettings({ activityPresence: { status: e.target.value } })
                                }
                                aria-label="Set your online status"
                            >
                                {STATUS_OPTIONS.map((opt) => (
                                    <option key={opt.id} value={opt.id}>
                                        {opt.label}
                                    </option>
                                ))}
                            </select>
                            <button
                                type="button"
                                className="comm-mini-btn"
                                onClick={() =>
                                    updateSettings({
                                        activityPresence: {
                                            chatNotifications: !(activity.chatNotifications !== false),
                                        },
                                    })
                                }
                                title={
                                    activity.chatNotifications !== false
                                        ? 'Mute chat notifications'
                                        : 'Enable chat notifications'
                                }
                            >
                                <i
                                    className={`fas ${
                                        activity.chatNotifications !== false && myStatus !== 'dnd'
                                            ? 'fa-bell'
                                            : 'fa-bell-slash'
                                    }`}
                                />
                            </button>
                        </div>

                        <form className="comm-inline-form" onSubmit={handleSendFriendRequest}>
                            <input
                                className="comm-input"
                                placeholder="Add @username..."
                                value={friendInput}
                                onChange={(e) => setFriendInput(e.target.value)}
                            />
                            <button type="submit" className="comm-btn primary" title="Send friend request">
                                <i className="fas fa-user-plus" />
                            </button>
                        </form>

                        {incomingRequests.length > 0 && (
                            <>
                                <div className="comm-section-label">
                                    <span>Requests ({incomingRequests.length})</span>
                                </div>
                                {incomingRequests.map((req) => (
                                    <div key={req.id} className="comm-req-card">
                                        <strong>
                                            {req.fromDisplayName}{' '}
                                            <small style={{ color: 'var(--text-secondary)' }}>
                                                @{req.fromUsername}
                                            </small>
                                        </strong>
                                        <div className="comm-req-actions">
                                            <button
                                                type="button"
                                                className="comm-btn primary"
                                                onClick={() => handleRespondRequest(req.id, 'accept')}
                                            >
                                                Accept
                                            </button>
                                            <button
                                                type="button"
                                                className="comm-btn"
                                                onClick={() => handleRespondRequest(req.id, 'decline')}
                                            >
                                                Decline
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </>
                        )}

                        <div className="comm-section-label">
                            <span>Friends ({friends.length})</span>
                        </div>
                        {friends.length === 0 ? (
                            <small style={{ color: 'var(--text-secondary)', fontSize: '0.74rem' }}>
                                Add friends by their username to DM or invite to private study rooms.
                            </small>
                        ) : (
                            friends.map((f) => {
                                const st = getUserStatusInfo(f.id);
                                return (
                                    <button
                                        key={f.id}
                                        type="button"
                                        className="comm-item-btn"
                                        onClick={() => handleOpenDm(f)}
                                        title={`Message @${f.username} · ${st.label}${st.activity ? ` (${st.activity})` : ''}`}
                                    >
                                        <span className="comm-item-label">
                                            <span
                                                className="comm-status-dot"
                                                style={{ background: st.color }}
                                            />
                                            {f.displayName}
                                        </span>
                                        <i className="fas fa-comment" style={{ fontSize: '0.7rem', opacity: 0.7 }} />
                                    </button>
                                );
                            })
                        )}

                        {outgoingRequests.length > 0 && (
                            <small style={{ color: 'var(--text-secondary)', fontSize: '0.7rem' }}>
                                Pending sent: {outgoingRequests.map((r) => `@${r.toUsername}`).join(', ')}
                            </small>
                        )}

                        <div className="comm-section-label">
                            <span>Direct Messages</span>
                        </div>
                        {dmConvs.map((c) => (
                            <button
                                key={c.id}
                                type="button"
                                className={`comm-item-btn${activeScope?.key === `conv:${c.id}` ? ' active' : ''}`}
                                onClick={() =>
                                    setActiveScope({
                                        key: `conv:${c.id}`,
                                        type: 'dm',
                                        title: c.name,
                                        topic: 'Direct message',
                                    })
                                }
                            >
                                <span className="comm-item-label">
                                    <span
                                        className={`comm-status-dot${c.otherUserId && isOnline(c.otherUserId) ? ' online' : ''}`}
                                    />
                                    {c.name}
                                </span>
                            </button>
                        ))}

                        <div className="comm-section-label">
                            <span>Group Chats ({groupConvs.length})</span>
                            <button
                                type="button"
                                className="comm-mini-btn"
                                onClick={() => setGroupModalOpen(true)}
                                title="New group chat"
                            >
                                <i className="fas fa-plus" />
                            </button>
                        </div>
                        {groupConvs.map((g) => (
                            <button
                                key={g.id}
                                type="button"
                                className={`comm-item-btn${activeScope?.key === `conv:${g.id}` ? ' active' : ''}`}
                                onClick={() =>
                                    setActiveScope({
                                        key: `conv:${g.id}`,
                                        type: 'group',
                                        title: g.name,
                                        topic: `${g.members?.length || 0} members`,
                                    })
                                }
                            >
                                <span className="comm-item-label">
                                    <i className="fas fa-user-group" /> {g.name}
                                </span>
                            </button>
                        ))}
                    </>
                ) : activeServer ? (
                    <>
                        <div className="comm-side-head">
                            <h3 title={activeServer.name}>{activeServer.name}</h3>
                            <span className="comm-badge-pill">
                                {activeServer.isPublic ? 'Public' : 'Private'}
                            </span>
                        </div>

                        <div className="comm-invite-box">
                            <span>
                                Code: <strong>{activeServer.inviteCode}</strong>
                            </span>
                            <button
                                type="button"
                                className="comm-mini-btn"
                                onClick={() => {
                                    navigator.clipboard?.writeText(activeServer.inviteCode).catch(() => {});
                                    showToast('Copied!', `Invite code ${activeServer.inviteCode}`, 'success');
                                }}
                            >
                                Copy
                            </button>
                        </div>

                        <form className="comm-inline-form" onSubmit={handleInviteToServer}>
                            <input
                                className="comm-input"
                                placeholder="Invite @username..."
                                value={inviteUserInput}
                                onChange={(e) => setInviteUserInput(e.target.value)}
                            />
                            <button type="submit" className="comm-btn primary" title="Invite to server">
                                +
                            </button>
                        </form>

                        <div className="comm-section-label">
                            <span>Text Channels</span>
                            <button
                                type="button"
                                className="comm-mini-btn"
                                onClick={() => {
                                    setChannelType('text');
                                    setChannelModalOpen(true);
                                }}
                                title="Create text channel"
                            >
                                <i className="fas fa-plus" />
                            </button>
                        </div>
                        {(activeServer.channels || [])
                            .filter((c) => c.type !== 'study')
                            .map((ch) => (
                                <button
                                    key={ch.id}
                                    type="button"
                                    className={`comm-item-btn${
                                        activeScope?.key === `server:${activeServer.id}:${ch.id}` ? ' active' : ''
                                    }`}
                                    onClick={() =>
                                        setActiveScope({
                                            key: `server:${activeServer.id}:${ch.id}`,
                                            type: 'channel',
                                            title: `#${ch.name}`,
                                            topic: ch.topic || '',
                                        })
                                    }
                                >
                                    <span className="comm-item-label"># {ch.name}</span>
                                </button>
                            ))}

                        <div className="comm-section-label">
                            <span>Study Voice Channels</span>
                            <button
                                type="button"
                                className="comm-mini-btn"
                                onClick={() => {
                                    setChannelType('study');
                                    setChannelModalOpen(true);
                                }}
                                title="Create study voice channel"
                            >
                                <i className="fas fa-plus" />
                            </button>
                        </div>
                        {(activeServer.channels || [])
                            .filter((c) => c.type === 'study')
                            .map((ch) => (
                                <button
                                    key={ch.id}
                                    type="button"
                                    className="comm-item-btn"
                                    onClick={() => {
                                        const roomCode = `${activeServer.inviteCode}-${ch.id}`.toUpperCase().slice(0, 14);
                                        onJoinStudyRoom?.(roomCode);
                                    }}
                                    title="Join live study voice/video room"
                                >
                                    <span className="comm-item-label">
                                        <i className="fas fa-volume-high" /> {ch.name}
                                    </span>
                                    <span style={{ fontSize: '0.66rem', opacity: 0.75 }}>Join</span>
                                </button>
                            ))}
                    </>
                ) : null}
            </aside>

            {/* MAIN CONTENT PANE */}
            <section className="comm-main-pane">
                {activeRail === 'discover' ? (
                    <>
                        <div className="comm-main-head">
                            <div className="comm-main-title">
                                <i className="fas fa-compass" />
                                <h3>Public Study Servers</h3>
                            </div>
                            <button
                                type="button"
                                className="comm-btn primary"
                                onClick={() => setServerModalOpen(true)}
                            >
                                + Create / Join by Code
                            </button>
                        </div>
                        <div className="comm-public-grid">
                            {publicServers.length === 0 ? (
                                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                                    No public servers yet — create the first Study Cafe server!
                                </p>
                            ) : (
                                publicServers.map((srv) => (
                                    <div key={srv.id} className="comm-public-card">
                                        <strong>{srv.name}</strong>
                                        <small>{srv.description || 'Public study community'}</small>
                                        <small>
                                            {srv.memberCount} member{srv.memberCount === 1 ? '' : 's'} · by{' '}
                                            {srv.ownerName}
                                        </small>
                                        <button
                                            type="button"
                                            className={`comm-btn${srv.joined ? '' : ' primary'}`}
                                            onClick={() =>
                                                srv.joined
                                                    ? setActiveRail(srv.id)
                                                    : handleJoinServer({ serverId: srv.id })
                                            }
                                        >
                                            {srv.joined ? 'Open Server' : 'Join Server'}
                                        </button>
                                    </div>
                                ))
                            )}
                        </div>
                    </>
                ) : !activeScope ? (
                    <div className="comm-empty-state">
                        <i className="fas fa-mug-hot" style={{ fontSize: '2rem', opacity: 0.65 }} />
                        <strong>{loading ? 'Loading community...' : 'Pick a friend, DM, group, or server channel'}</strong>
                        <span>
                            Create a private server for your study squad, browse public servers, or add
                            friends by @username.
                        </span>
                    </div>
                ) : (
                    <>
                        <div className="comm-main-head">
                            <div className="comm-main-title">
                                <h3>{activeScope.title}</h3>
                                {activeScope.topic && (
                                    <span className="comm-main-topic">· {activeScope.topic}</span>
                                )}
                            </div>
                        </div>

                        <div className="comm-msg-stream" ref={msgStreamRef}>
                            {messages.length === 0 ? (
                                <div className="comm-empty-state">
                                    <span>No messages here yet. Say hi!</span>
                                </div>
                            ) : (
                                messages.map((m) => (
                                    <div key={m.id} className="comm-msg-row">
                                        <div className="comm-msg-avatar">{initials(m.senderName)}</div>
                                        <div className="comm-msg-body">
                                            <div className="comm-msg-meta">
                                                <strong>
                                                    {m.senderName}
                                                    {m.senderId === meId ? ' (You)' : ''}
                                                </strong>
                                                <small>
                                                    {new Date(m.createdAt).toLocaleTimeString([], {
                                                        hour: '2-digit',
                                                        minute: '2-digit',
                                                    })}
                                                </small>
                                            </div>
                                            <div className="comm-msg-text">
                                                {renderMessageWithLinks(m.content, onJoinStudyRoom)}
                                            </div>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        <div className="comm-typing-line">
                            {activeTypingNames.length > 0
                                ? `${activeTypingNames.join(', ')} ${activeTypingNames.length === 1 ? 'is' : 'are'} typing...`
                                : ''}
                        </div>

                        <form className="comm-composer" onSubmit={handleSendMessage}>
                            <input
                                className="comm-input"
                                placeholder={`Message ${activeScope.title}...`}
                                value={draft}
                                onChange={(e) => handleDraftChange(e.target.value)}
                            />
                            <button type="submit" className="comm-btn primary" disabled={!draft.trim()}>
                                Send
                            </button>
                        </form>
                    </>
                )}
            </section>

            {/* CREATE / JOIN SERVER MODAL */}
            {serverModalOpen &&
                createPortal(
                    <div className="notes-modal-overlay" onClick={() => setServerModalOpen(false)}>
                        <div className="notes-modal-card small" onClick={(e) => e.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-server" /> Create or Join Server
                                </h3>
                                <button
                                    type="button"
                                    className="notes-modal-close"
                                    onClick={() => setServerModalOpen(false)}
                                >
                                    &times;
                                </button>
                            </div>
                            <form className="notes-inline-form" onSubmit={handleCreateServer}>
                                <label>
                                    New Server Name
                                    <input
                                        className="notes-modal-input"
                                        placeholder="e.g. Finals Prep Squad"
                                        value={serverName}
                                        onChange={(e) => setServerName(e.target.value)}
                                    />
                                </label>
                                <label>
                                    Description (optional)
                                    <input
                                        className="notes-modal-input"
                                        placeholder="What are you studying?"
                                        value={serverDesc}
                                        onChange={(e) => setServerDesc(e.target.value)}
                                    />
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <input
                                        type="checkbox"
                                        checked={serverPublic}
                                        onChange={(e) => setServerPublic(e.target.checked)}
                                    />
                                    <span>Public server (anyone can discover &amp; join)</span>
                                </label>
                                <button type="submit" className="page-btn primary">
                                    Create Server
                                </button>
                            </form>

                            <hr style={{ margin: '1rem 0', borderColor: 'var(--border-color)' }} />

                            <div className="notes-inline-form">
                                <label>
                                    Join Private Server with Invite Code
                                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                                        <input
                                            className="notes-modal-input"
                                            placeholder="e.g. A1B2C3"
                                            value={joinCodeInput}
                                            onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                                        />
                                        <button
                                            type="button"
                                            className="page-btn primary"
                                            onClick={() => handleJoinServer({ inviteCode: joinCodeInput })}
                                        >
                                            Join
                                        </button>
                                    </div>
                                </label>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}

            {/* ADD CHANNEL MODAL */}
            {channelModalOpen &&
                createPortal(
                    <div className="notes-modal-overlay" onClick={() => setChannelModalOpen(false)}>
                        <div className="notes-modal-card small" onClick={(e) => e.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-hashtag" /> New Channel
                                </h3>
                                <button
                                    type="button"
                                    className="notes-modal-close"
                                    onClick={() => setChannelModalOpen(false)}
                                >
                                    &times;
                                </button>
                            </div>
                            <form className="notes-inline-form" onSubmit={handleCreateChannel}>
                                <label>
                                    Channel Name
                                    <input
                                        className="notes-modal-input"
                                        placeholder={channelType === 'study' ? 'Quiet Desk 2' : 'calculus-help'}
                                        value={channelName}
                                        onChange={(e) => setChannelName(e.target.value)}
                                    />
                                </label>
                                <label>
                                    Type
                                    <select
                                        className="notes-modal-input"
                                        value={channelType}
                                        onChange={(e) => setChannelType(e.target.value)}
                                    >
                                        <option value="text">Text Channel</option>
                                        <option value="study">Study Voice/Video Room</option>
                                    </select>
                                </label>
                                <div className="notes-modal-actions">
                                    <button type="submit" className="page-btn primary">
                                        Create
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>,
                    document.body
                )}

            {/* CREATE GROUP CHAT MODAL */}
            {groupModalOpen &&
                createPortal(
                    <div className="notes-modal-overlay" onClick={() => setGroupModalOpen(false)}>
                        <div className="notes-modal-card small" onClick={(e) => e.stopPropagation()}>
                            <div className="notes-modal-header">
                                <h3>
                                    <i className="fas fa-user-group" /> New Group Chat
                                </h3>
                                <button
                                    type="button"
                                    className="notes-modal-close"
                                    onClick={() => setGroupModalOpen(false)}
                                >
                                    &times;
                                </button>
                            </div>
                            <form className="notes-inline-form" onSubmit={handleCreateGroup}>
                                <label>
                                    Group Name
                                    <input
                                        className="notes-modal-input"
                                        placeholder="e.g. Organic Chem Group"
                                        value={groupName}
                                        onChange={(e) => setGroupName(e.target.value)}
                                    />
                                </label>
                                <div className="ai-memory-checklist">
                                    {friends.length === 0 ? (
                                        <small style={{ color: 'var(--text-secondary)' }}>
                                            Add friends first to start a group chat.
                                        </small>
                                    ) : (
                                        friends.map((f) => {
                                            const checked = groupMemberIds.includes(f.id);
                                            return (
                                                <label key={f.id} className="ai-memory-check-item">
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={() =>
                                                            setGroupMemberIds((prev) =>
                                                                checked
                                                                    ? prev.filter((id) => id !== f.id)
                                                                    : [...prev, f.id]
                                                            )
                                                        }
                                                    />
                                                    <span>
                                                        {f.displayName} (@{f.username})
                                                    </span>
                                                </label>
                                            );
                                        })
                                    )}
                                </div>
                                <div className="notes-modal-actions">
                                    <button type="submit" className="page-btn primary">
                                        Create Group
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
}
