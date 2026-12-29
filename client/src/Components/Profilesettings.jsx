import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCafe } from '../context/useCafe';
import { uploadImageToCloud } from '../config/api';
import {
    BASE_THEME_GROUPS,
    getLocalDateKey,
    safeReadJson,
} from '../context/cafeConstants';
import { STATUS_OPTIONS } from '../utils/chatHelpers';
import { getPwaState, promptPwaInstall, subscribePwaState } from '../utils/registerPwa';
import './Profilesettings.css';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
const MIN_PASSWORD_LENGTH = 8;

const NAV_SECTIONS = [
    { group: 'User settings', items: [
        { id: 'account', icon: 'fas fa-user', label: 'Account' },
        { id: 'appearance', icon: 'fas fa-palette', label: 'Theme & appearance' },
        { id: 'activity', icon: 'fas fa-chart-line', label: 'Activity' },
    ]},
    { group: 'Privacy', items: [
        { id: 'privacy', icon: 'fas fa-user-lock', label: 'Privacy' },
        { id: 'danger-zone', icon: 'fas fa-triangle-exclamation', label: 'Danger Zone' },
    ]},
];

export default function Profilesettings() {
    const navigate = useNavigate();
    const {
        theme,
        setTheme,
        selectedTimezone,
        settings,
        updateSettings,
        user,
        profile,
        isAuthenticated,
        updateProfile,
        saveAccountCredentials,
        scheduleAccountDeletion,
        now,
        showToast,
        openConfirm,
    } = useCafe();

    const avatarInputRef = useRef(null);
    const [avatarUploading, setAvatarUploading] = useState(false);
    const [savingAccount, setSavingAccount] = useState(false);

    const [activeSection, setActiveSection] = useState('account');
    const [displayName, setDisplayName] = useState(
        profile.displayName || profile.firstName || user?.displayName || ''
    );
    const [username, setUsername] = useState(profile.username || user?.username || '');
    const [email, setEmail] = useState(user?.email || profile.email || '');
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmNewPassword, setConfirmNewPassword] = useState('');
    const [deletePassword, setDeletePassword] = useState('');
    const [deleteError, setDeleteError] = useState('');
    const [deletingAccount, setDeletingAccount] = useState(false);
    const [pwaState, setPwaState] = useState(() => getPwaState());
    const [showPwaUninstallHelp, setShowPwaUninstallHelp] = useState(false);

    useEffect(() => {
        return subscribePwaState(setPwaState);
    }, []);

    const todayKey = getLocalDateKey(now);
    const usernameChanges = profile.usernameChanges || {};
    const changesToday = usernameChanges.date === todayKey ? Number(usernameChanges.count || 0) : 0;
    const savedGoalsCount = safeReadJson('dailyGoals', []).length;
    const savedDeadlinesCount = safeReadJson('deadlines', []).length;
    const savedBooksCount = safeReadJson('studyCafeBookshelf', []).length;

    const handleSaveAccount = async () => {
        const cleanedDisplayName = displayName.trim();
        const cleanedUsername = username.trim();
        const cleanedEmail = email.trim();

        if (!cleanedDisplayName) {
            showToast('Display name required', 'Display name cannot be empty.', 'warning');
            return;
        }
        if (!cleanedUsername || !USERNAME_REGEX.test(cleanedUsername)) {
            showToast('Invalid username', 'Use 3–20 letters, numbers, or underscores.', 'warning');
            return;
        }
        if (!cleanedEmail || !EMAIL_REGEX.test(cleanedEmail)) {
            showToast('Invalid email', 'Please enter a valid email address.', 'warning');
            return;
        }
        const usernameChanged = cleanedUsername !== (profile.username || user?.username || '');
        if (usernameChanged && changesToday >= 3) {
            showToast('Daily limit reached', 'You can change your username up to 3 times per day.', 'warning');
            return;
        }

        const updates = {
            displayName: cleanedDisplayName,
            firstName: cleanedDisplayName,
            email: cleanedEmail,
        };
        if (usernameChanged) {
            updates.username = cleanedUsername;
        }
        if (newPassword) {
            if (!newPassword.trim() || newPassword.length < MIN_PASSWORD_LENGTH) {
                showToast(
                    'Password too short',
                    `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
                    'warning'
                );
                return;
            }
            if (newPassword !== confirmNewPassword) {
                showToast('Passwords do not match', 'Confirm new password must match new password.', 'warning');
                return;
            }
            if (!currentPassword) {
                showToast('Current password required', 'Enter your current password to set a new password.', 'warning');
                return;
            }
            updates.currentPassword = currentPassword;
            updates.newPassword = newPassword;
        }

        setSavingAccount(true);
        const result = await saveAccountCredentials(updates);
        setSavingAccount(false);

        if (!result.ok) {
            showToast('Update failed', result.error || 'Could not update account.', 'error');
            return;
        }
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        showToast(
            'Profile saved',
            isAuthenticated ? 'Synced to your Study Cafe cloud account.' : 'Saved locally.',
            'success'
        );
    };

    const handleAvatarUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setAvatarUploading(true);
        const uploaded = await uploadImageToCloud(file, 'avatar');
        setAvatarUploading(false);
        e.target.value = '';
        if (!uploaded.ok || !uploaded.url) {
            showToast('Avatar upload failed', uploaded.error || 'Check Cloudinary config or sign in.', 'warning');
            return;
        }
        updateProfile({ avatarUrl: uploaded.url, photoURL: uploaded.url }, { localOnly: true });
        showToast('Avatar updated', 'Profile picture uploaded to Cloudinary!', 'success');
    };

    const toggleActivityFlag = (key) => {
        updateSettings((prev) => ({
            activityPresence: {
                ...prev.activityPresence,
                [key]: !prev.activityPresence?.[key],
            },
        }));
    };

    const togglePrivacyFlag = (key) => {
        updateSettings((prev) => ({
            privacy: {
                ...prev.privacy,
                [key]: !prev.privacy?.[key],
            },
        }));
    };

    const handleExportLocalData = () => {
        const snapshot = {
            exportedAt: new Date().toISOString(),
            profile,
            settings,
            dailyGoals: safeReadJson('dailyGoals', []),
            cafeTasks: safeReadJson('cafeTasks', []),
            deadlines: safeReadJson('deadlines', []),
            activitySessions: safeReadJson('activitySessions', []),
            notesBookshelf: safeReadJson('notesBookshelf', []),
        };
        const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `study-cafe-backup-${todayKey}.json`;
        link.click();
        URL.revokeObjectURL(url);
        showToast('Backup exported', 'Downloaded your local Study Cafe JSON backup.', 'success');
    };

    const handleScheduleAccountDeletion = () => {
        setDeleteError('');
        if (!deletePassword) {
            setDeleteError('Please enter your current password to confirm account deletion.');
            return;
        }

        openConfirm({
            title: 'Schedule Account Deletion (30 Days)',
            message:
                'Your account will be signed out immediately and permanently deleted after 30 days. You can log back in anytime within 30 days to restore your account and all Study Cafe data.',
            confirmText: 'Schedule Deletion',
            onConfirm: async () => {
                setDeletingAccount(true);
                const result = await scheduleAccountDeletion(deletePassword);
                setDeletingAccount(false);

                if (!result.ok) {
                    setDeleteError(result.error || 'Could not schedule deletion.');
                    showToast('Deletion failed', result.error || 'Incorrect password.', 'error');
                    return;
                }

                const notice =
                    result.message ||
                    'Your account is scheduled for permanent deletion in 30 days. Log in anytime within 30 days to restore it.';
                showToast('Deletion scheduled', 'You have 30 days to restore your account.', 'info');
                navigate('/login', {
                    state: { prefillEmail: user?.email || '', notice },
                });
            },
        });
    };

    const activity = settings.activityPresence || {};
    const privacy = settings.privacy || {};
    const isAutumnTheme = true;
    const profileAvatarUrl =
        user?.photoURL ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName || 'Cafe')}&background=c95114&color=fff&size=128`;

    return (
        <main className={`profile-main${isAutumnTheme ? ' autumn-profile-bento' : ''}`}>
                {isAutumnTheme ? (
                    <div className="autumn-tab-ribbon autumn-profile-ribbon" role="tablist" aria-label="Profile settings sections">
                        <div className="autumn-ribbon-group">
                            {NAV_SECTIONS.flatMap((g) => g.items).map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    className={`autumn-ribbon-pill${activeSection === item.id ? ' active' : ''}${item.id === 'danger-zone' ? ' danger-soft' : ''}`}
                                    onClick={() => setActiveSection(item.id)}
                                >
                                    <i className={item.icon} /> {item.label}
                                </button>
                            ))}
                        </div>
                        <div className="autumn-ribbon-group">
                            <Link className="autumn-ribbon-pill" to="/">
                                <i className="fas fa-arrow-left" /> Home
                            </Link>
                        </div>
                    </div>
                ) : (
                <div className="profile-page-card profile-settings-header">
                    <div>
                        <h2>
                            <i className="fas fa-user-circle" /> Profile settings
                        </h2>
                        <p>
                            {user?.email || 'Local profile'} ·{' '}
                            <span className="premium-badge">
                                <i className="fas fa-crown" /> {settings.plan === 'premium' ? 'Premium' : 'Free'}
                            </span>
                        </p>
                    </div>
                    <Link className="profile-btn" to="/">
                        <i className="fas fa-arrow-left" /> Dashboard
                    </Link>
                </div>
                )}

                <div className={`profile-page-card settings-discord-layout${isAutumnTheme ? ' autumn-settings-bento-card autumn-leaf-dual' : ''}`}>
                    {!isAutumnTheme && (
                    <aside className="settings-discord-nav" aria-label="Profile settings sections">
                        {NAV_SECTIONS.map((group) => (
                            <div key={group.group} className="settings-nav-group">
                                <div className="settings-nav-label">{group.group}</div>
                                {group.items.map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        className={`settings-nav-link${activeSection === item.id ? ' active' : ''}`}
                                        onClick={() => setActiveSection(item.id)}
                                    >
                                        <i className={item.icon} /> {item.label}
                                    </button>
                                ))}
                            </div>
                        ))}
                    </aside>
                    )}

                    <div className="settings-discord-content">
                        {isAutumnTheme && activeSection === 'account' && (
                            <div className="autumn-profile-identity-strip">
                                <img src={profileAvatarUrl} alt="Profile avatar" className="autumn-profile-avatar-lg" />
                                <div className="autumn-profile-id-meta">
                                    <strong>{displayName || 'Student'}</strong>
                                    <span>{user?.email || 'Local profile'} · {settings.plan === 'premium' ? 'Premium' : 'Free Plan'}</span>
                                </div>
                                <div className="autumn-profile-id-pills">
                                    <span className="autumn-ribbon-stat">{savedGoalsCount} Goals</span>
                                    <span className="autumn-ribbon-stat">{savedDeadlinesCount} Deadlines</span>
                                    <span className="autumn-ribbon-stat">{savedBooksCount} Notebooks</span>
                                </div>
                            </div>
                        )}
                        {activeSection === 'account' && (
                            <section>
                                <h3 className="settings-section-title">
                                    <i className="fas fa-user" /> Account
                                </h3>
                                <div className="profile-grid">
                                    <div className="profile-panel">
                                        <h3><i className="fas fa-id-card" /> Identity</h3>
                                        <label className="profile-field">
                                            Display name
                                            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Shown around Study Cafe" />
                                        </label>
                                        <label className="profile-field">
                                            Username ({changesToday}/3 changes used today)
                                            <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="letters, numbers, _" />
                                        </label>
                                        <label className="profile-field">
                                            Email
                                            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
                                        </label>
                                        <label className="profile-field">
                                            Current password
                                            <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} placeholder="Required when changing password" />
                                        </label>
                                        <label className="profile-field">
                                            New password
                                            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Min 8 characters (leave blank to keep current)" />
                                        </label>
                                        <label className="profile-field">
                                            Confirm new password
                                            <input type="password" value={confirmNewPassword} onChange={(e) => setConfirmNewPassword(e.target.value)} placeholder="Re-enter new password" />
                                        </label>
                                    </div>
                                    <div className="profile-panel">
                                        <h3><i className="fas fa-circle-info" /> Account summary</h3>
                                        <div className="account-summary-list">
                                            <div className="account-summary-row">
                                                <span>Status</span>
                                                <strong>{user?.status === 'deactivated' ? 'Deactivated' : 'Active'}</strong>
                                            </div>
                                            <div className="account-summary-row">
                                                <span>Active theme</span>
                                                <strong>{theme}</strong>
                                            </div>
                                            <div className="account-summary-row">
                                                <span>Timezone</span>
                                                <strong>{selectedTimezone}</strong>
                                            </div>
                                            <div className="account-summary-row">
                                                <span>Study style</span>
                                                <strong>{profile.learningStyle || 'Not set yet'}</strong>
                                            </div>
                                            <div className="account-summary-row">
                                                <span>Local workspace</span>
                                                <strong>{savedGoalsCount} goals · {savedDeadlinesCount} deadlines · {savedBooksCount} notebooks</strong>
                                            </div>
                                        </div>
                                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '1rem' }}>
                                            <input
                                                ref={avatarInputRef}
                                                type="file"
                                                accept="image/*"
                                                style={{ display: 'none' }}
                                                onChange={handleAvatarUpload}
                                            />
                                            <button
                                                type="button"
                                                className="profile-btn"
                                                disabled={avatarUploading}
                                                onClick={() => avatarInputRef.current?.click()}
                                            >
                                                <i className="fas fa-camera" />{' '}
                                                {avatarUploading ? 'Uploading avatar...' : 'Upload avatar (Cloudinary)'}
                                            </button>
                                            <button type="button" className="profile-btn" onClick={() => navigate('/questionnaire')}>
                                                <i className="fas fa-sliders" /> Re-open questionnaire
                                            </button>
                                            <button type="button" className="profile-btn" onClick={() => setActiveSection('appearance')}>
                                                <i className="fas fa-palette" /> Change theme
                                            </button>
                                        </div>
                                    </div>
                                </div>
                                <div className="profile-actions">
                                    <button type="button" className="profile-btn primary" disabled={savingAccount} onClick={handleSaveAccount}>
                                        <i className="fas fa-save" /> {savingAccount ? 'Saving...' : 'Save settings'}
                                    </button>
                                </div>
                            </section>
                        )}

                        {activeSection === 'appearance' && (
                            <section>
                                <h3 className="settings-section-title">
                                    <i className="fas fa-palette" /> Theme &amp; appearance
                                </h3>

                                <div className="profile-panel">
                                    <h3><i className="fas fa-swatchbook" /> Choose your theme</h3>
                                    {BASE_THEME_GROUPS.map((group) => (
                                        <div key={group.title} className="profile-theme-group">
                                            <h4>{group.title}</h4>
                                            <div className="profile-theme-grid">
                                                {group.themes.map(([id, label, color]) => (
                                                    <button
                                                        key={id}
                                                        type="button"
                                                        className={`profile-theme-btn${theme === id ? ' active' : ''}`}
                                                        onClick={() => setTheme(id)}
                                                    >
                                                        <span className="theme-dot" style={{ background: color }} />
                                                        <span>{label}</span>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <div className="profile-panel" style={{ marginTop: '1rem' }}>
                                    <h3><i className="fas fa-mobile-screen-button" /> Install Study Cafe App</h3>
                                    {pwaState.isInstalled ? (
                                        <div style={{ display: 'grid', gap: '0.65rem' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                                                <p style={{ margin: 0, opacity: 0.85, fontSize: '0.92rem' }}>
                                                    <i className="fas fa-circle-check" /> Study Cafe is installed on this device.
                                                </p>
                                                <button
                                                    type="button"
                                                    className="profile-btn"
                                                    aria-expanded={showPwaUninstallHelp}
                                                    onClick={() => setShowPwaUninstallHelp((visible) => !visible)}
                                                >
                                                    <i className="fas fa-trash-can" /> {showPwaUninstallHelp ? 'Hide uninstall steps' : 'Uninstall app'}
                                                </button>
                                            </div>
                                            {showPwaUninstallHelp && (
                                                <ul style={{ margin: 0, paddingLeft: '1.25rem', opacity: 0.85, fontSize: '0.9rem', lineHeight: 1.6 }}>
                                                    <li><strong>iPad or iPhone:</strong> Touch and hold the Home Screen icon, then tap <strong>Remove App</strong>.</li>
                                                    <li><strong>Android:</strong> Touch and hold the icon, then tap <strong>Uninstall</strong>.</li>
                                                    <li><strong>Windows or macOS:</strong> Right-click the app in the Start menu, Applications, or Dock, then choose <strong>Uninstall</strong> or <strong>Remove</strong>.</li>
                                                    <li><strong>Browser:</strong> Remove Study Cafe from the browser&apos;s installed apps list.</li>
                                                </ul>
                                            )}
                                        </div>
                                    ) : (
                                        <div style={{ display: 'grid', gap: '0.65rem' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                                                {pwaState.canInstall ? (
                                                    <p style={{ margin: 0, opacity: 0.85, fontSize: '0.9rem' }}>
                                                        Install Study Cafe on your home screen or desktop for full-screen focus mode.
                                                    </p>
                                                ) : (
                                                    <p style={{ margin: 0, opacity: 0.85, fontSize: '0.9rem', lineHeight: 1.5 }}>
                                                        {pwaState.isIos
                                                            ? 'Install Study Cafe from Safari using Share, then Add to Home Screen.'
                                                            : 'If Study Cafe is installed, use these steps to remove it. Otherwise, install it from your browser app menu when available.'}
                                                    </p>
                                                )}
                                                {pwaState.canInstall && (
                                                    <button
                                                        type="button"
                                                        className="profile-btn primary"
                                                        onClick={async () => {
                                                            const result = await promptPwaInstall();
                                                            if (result?.outcome === 'accepted') {
                                                                showToast('App installed', 'Study Cafe was added to your device.', 'success');
                                                            }
                                                        }}
                                                    >
                                                        <i className="fas fa-download" /> Install app
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    className="profile-btn"
                                                    aria-expanded={showPwaUninstallHelp}
                                                    onClick={() => setShowPwaUninstallHelp((visible) => !visible)}
                                                >
                                                    <i className="fas fa-trash-can" /> {showPwaUninstallHelp ? 'Hide uninstall steps' : 'Uninstall app'}
                                                </button>
                                            </div>
                                            {showPwaUninstallHelp && (
                                                <ul style={{ margin: 0, paddingLeft: '1.25rem', opacity: 0.85, fontSize: '0.9rem', lineHeight: 1.6 }}>
                                                    <li><strong>iPad or iPhone:</strong> Touch and hold the Home Screen icon, then tap <strong>Remove App</strong>.</li>
                                                    <li><strong>Android:</strong> Touch and hold the icon, then tap <strong>Uninstall</strong>.</li>
                                                    <li><strong>Windows or macOS:</strong> Right-click the app in the Start menu, Applications, or Dock, then choose <strong>Uninstall</strong> or <strong>Remove</strong>.</li>
                                                    <li><strong>Browser:</strong> Remove Study Cafe from the browser&apos;s installed apps list.</li>
                                                </ul>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </section>
                        )}

                        {activeSection === 'activity' && (
                            <section>
                                <h3 className="settings-section-title">
                                    <i className="fas fa-chart-line" /> Activity &amp; Status
                                </h3>
                                <div className="profile-grid">
                                    <div className="profile-panel">
                                        <h3><i className="fas fa-signal" /> Your Online Status</h3>
                                        <div style={{ display: 'grid', gap: '0.45rem', marginBottom: '1rem' }}>
                                            {STATUS_OPTIONS.map((opt) => {
                                                const active = (activity.status || 'online') === opt.id;
                                                return (
                                                    <button
                                                        key={opt.id}
                                                        type="button"
                                                        className={`profile-btn${active ? ' primary' : ''}`}
                                                        style={{ justifyContent: 'flex-start', textAlign: 'left', gap: '0.6rem' }}
                                                        onClick={() => updateSettings({ activityPresence: { status: opt.id } })}
                                                    >
                                                        <span
                                                            style={{
                                                                width: 10,
                                                                height: 10,
                                                                borderRadius: '50%',
                                                                background: opt.color,
                                                                flexShrink: 0,
                                                            }}
                                                        />
                                                        <span style={{ display: 'grid' }}>
                                                            <strong>{opt.label}</strong>
                                                            <small style={{ opacity: 0.78, fontWeight: 400 }}>{opt.desc}</small>
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <h3><i className="fas fa-bell" /> Chat Notifications</h3>
                                        {[
                                            ['chatNotifications', 'Message notifications', 'Show pop-up alerts for new messages in Voice Chat, DMs, or Servers (automatically muted in Do Not Disturb).'],
                                            ['notificationSound', 'Notification chime', 'Play a subtle chime sound when messages arrive.'],
                                        ].map(([key, title, copy]) => (
                                            <div key={key} className="profile-switch-row">
                                                <div className="profile-switch-copy">
                                                    <strong>{title}</strong>
                                                    <span>{copy}</span>
                                                </div>
                                                <button type="button" className={`profile-switch${activity[key] !== false ? ' active' : ''}`} onClick={() => toggleActivityFlag(key)} />
                                            </div>
                                        ))}
                                    </div>
                                    <div className="profile-panel">
                                        <h3><i className="fas fa-user-lock" /> Study Presence &amp; Sharing</h3>
                                        {[
                                            ['showStudyStatus', 'Share online status', 'Lets friends see whether you are Online, Idle, or Do Not Disturb.'],
                                            ['showFocusTimer', 'Show focus timer activity', 'Shares when you are in a focus session.'],
                                            ['spotifyOnDashboard', 'Show Spotify player on Home', 'Toggle the embedded Spotify player card on your Dashboard.'],
                                            ['showVoiceRoom', 'Show voice room activity', 'Shows when you join a live Study Room.'],
                                        ].map(([key, title, copy]) => (
                                            <div key={key} className="profile-switch-row">
                                                <div className="profile-switch-copy">
                                                    <strong>{title}</strong>
                                                    <span>{copy}</span>
                                                </div>
                                                <button type="button" className={`profile-switch${activity[key] !== false ? ' active' : ''}`} onClick={() => toggleActivityFlag(key)} />
                                            </div>
                                        ))}
                                        <label className="profile-field" style={{ marginTop: '0.8rem' }}>
                                            Who can see activity
                                            <select
                                                value={activity.visibility || 'friends'}
                                                onChange={(e) => updateSettings({ activityPresence: { visibility: e.target.value } })}
                                            >
                                                <option value="private">Private (hide from everyone)</option>
                                                <option value="friends">Friends only</option>
                                                <option value="public">Public</option>
                                            </select>
                                        </label>
                                        <div className="account-summary-list" style={{ marginTop: '1rem' }}>
                                            <div className="account-summary-row">
                                                <span>Current status</span>
                                                <strong style={{ textTransform: 'capitalize' }}>
                                                    {activity.visibility === 'private' || activity.showStudyStatus === false
                                                        ? 'Hidden'
                                                        : activity.status || 'online'}
                                                </strong>
                                            </div>
                                            <div className="account-summary-row">
                                                <span>Visible signals</span>
                                                <strong>
                                                    {[
                                                        activity.showStudyStatus !== false && 'Status',
                                                        activity.showFocusTimer !== false && 'Timer',
                                                        activity.showVoiceRoom !== false && 'Voice',
                                                        activity.spotifyOnDashboard !== false && 'Spotify',
                                                    ].filter(Boolean).join(', ') || 'None shared'}
                                                </strong>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </section>
                        )}

                        {activeSection === 'privacy' && (
                            <section>
                                <h3 className="settings-section-title">
                                    <i className="fas fa-user-lock" /> Privacy &amp; data
                                </h3>
                                <div className="profile-grid">
                                    <div className="profile-panel">
                                        <h3><i className="fas fa-shield-alt" /> Controls</h3>
                                        <div className="profile-switch-row">
                                            <div className="profile-switch-copy">
                                                <strong>Allow friend requests</strong>
                                                <span>Let other Study Cafe members invite you to study rooms.</span>
                                            </div>
                                            <button type="button" className={`profile-switch${privacy.allowFriendRequests ? ' active' : ''}`} onClick={() => togglePrivacyFlag('allowFriendRequests')} />
                                        </div>
                                        <div className="profile-switch-row">
                                            <div className="profile-switch-copy">
                                                <strong>Share study stats</strong>
                                                <span>Show daily focus hours on study room leaderboards.</span>
                                            </div>
                                            <button type="button" className={`profile-switch${privacy.shareStudyStats ? ' active' : ''}`} onClick={() => togglePrivacyFlag('shareStudyStats')} />
                                        </div>
                                    </div>
                                    <div className="profile-panel">
                                        <h3><i className="fas fa-download" /> Backup</h3>
                                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', lineHeight: 1.5, marginBottom: '0.9rem' }}>
                                            Download a JSON snapshot of your locally stored goals, quests, deadlines, activity sessions, and notes.
                                        </p>
                                        <button type="button" className="profile-btn primary" onClick={handleExportLocalData}>
                                            <i className="fas fa-file-export" /> Export local backup
                                        </button>
                                    </div>
                                </div>
                            </section>
                        )}

                        {activeSection === 'danger-zone' && (
                            <section>
                                <h3 className="settings-section-title">
                                    <i className="fas fa-triangle-exclamation" /> Danger Zone
                                </h3>
                                <div className="profile-grid">
                                    <div className="profile-panel">
                                        <h3><i className="fas fa-shield-alt" /> Back up before resetting</h3>
                                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', lineHeight: 1.55, marginBottom: '1rem' }}>
                                            Save a copy of your goals, deadlines, sessions, and notebooks before clearing this browser&apos;s workspace.
                                        </p>
                                        <button type="button" className="profile-btn primary" onClick={handleExportLocalData}>
                                            <i className="fas fa-file-export" /> Export JSON backup
                                        </button>
                                    </div>
                                    <div className="profile-panel">
                                        <h3><i className="fas fa-user-slash" /> Delete account (30-day grace period)</h3>
                                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', lineHeight: 1.55, marginBottom: '0.85rem' }}>
                                            Deleting your account signs you out now and schedules permanent deletion after <strong>30 days</strong>. If you change your mind before then, simply log back in and click <strong>Restore Account</strong> to recover everything.
                                        </p>
                                        <label className="profile-field">
                                            Confirm your password
                                            <input
                                                type="password"
                                                value={deletePassword}
                                                onChange={(e) => {
                                                    setDeletePassword(e.target.value);
                                                    setDeleteError('');
                                                }}
                                                placeholder="Enter your account password"
                                            />
                                        </label>
                                        {deleteError && (
                                            <p className="profile-danger-error">{deleteError}</p>
                                        )}
                                        <button
                                            type="button"
                                            className="profile-btn danger"
                                            disabled={deletingAccount}
                                            onClick={handleScheduleAccountDeletion}
                                        >
                                            <i className="fas fa-trash-alt" />{' '}
                                            {deletingAccount ? 'Scheduling deletion...' : 'Delete my account'}
                                        </button>
                                    </div>
                                </div>
                            </section>
                        )}
                    </div>
                </div>
            </main>
    );
}
