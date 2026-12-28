import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCafe } from '../context/useCafe';
import { API_BASE, apiRequest } from '../config/api';
import './Login.css';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
const MIN_PASSWORD_LENGTH = 8;

function consumeAuthFlash() {
    try {
        const raw = sessionStorage.getItem('studyCafeAuthFlash');
        if (!raw) return null;
        sessionStorage.removeItem('studyCafeAuthFlash');
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function sendCancelLoginBeacon(challengeId) {
    if (!challengeId) return;
    try {
        const blob = new Blob([JSON.stringify({ challengeId })], { type: 'text/plain' });
        if (navigator.sendBeacon) {
            navigator.sendBeacon(`${API_BASE}/auth/cancel-pending-login`, blob);
        }
    } catch {
        // ignore beacon errors
    }
}

export default function Login() {
    const navigate = useNavigate();
    const location = useLocation();
    const {
        loginUser,
        verifyLoginOtp,
        resendLoginOtp,
        cancelPendingLogin,
        restoreScheduledAccount,
        showToast,
    } = useCafe();

    const [initialFlash] = useState(() => consumeAuthFlash());
    const [identifier, setIdentifier] = useState(
        () => location.state?.prefillEmail || initialFlash?.prefillEmail || ''
    );
    const [noticeBanner, setNoticeBanner] = useState(
        () => location.state?.notice || initialFlash?.notice || ''
    );
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [identifierError, setIdentifierError] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [loginError, setLoginError] = useState('');
    const [accountNotFound, setAccountNotFound] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    // 2-step Login / Restore OTP modal (no direct login without verifying OTP!)
    const [loginOtpModal, setLoginOtpModal] = useState(null); // { challengeId, email, purpose, otp, busy, status, isError }
    const activeChallengeRef = useRef('');

    // 30-day scheduled deletion restore prompt modal
    const [restoreModal, setRestoreModal] = useState(null); // { identifier, email, daysRemaining, scheduledDate, busy, error }

    // Forgot password OTP modal (2-step real backend flow)
    const [forgotOpen, setForgotOpen] = useState(false);
    const [resetStep, setResetStep] = useState(1);
    const [resetIdentifier, setResetIdentifier] = useState('');
    const [resetOtp, setResetOtp] = useState('');
    const [resetNewPassword, setResetNewPassword] = useState('');
    const [resetConfirmPassword, setResetConfirmPassword] = useState('');
    const [resetBusy, setResetBusy] = useState(false);
    const [resetStatus, setResetStatus] = useState({ text: '', error: false });

    // Cancel pending login OTP if user closes/exits page before verifying
    useEffect(() => {
        activeChallengeRef.current = loginOtpModal?.challengeId || '';
    }, [loginOtpModal?.challengeId]);

    useEffect(() => {
        const handleBeforeUnload = () => {
            if (activeChallengeRef.current) {
                sendCancelLoginBeacon(activeChallengeRef.current);
            }
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
            if (activeChallengeRef.current) {
                sendCancelLoginBeacon(activeChallengeRef.current);
            }
        };
    }, []);

    const validateIdentifier = (raw = identifier) => {
        const trimmed = raw.trim();
        if (!trimmed) {
            setIdentifierError('Please enter your email address or username.');
            return false;
        }
        if (trimmed.includes('@')) {
            if (!EMAIL_REGEX.test(trimmed)) {
                setIdentifierError('Please enter a valid email address (e.g. name@example.com).');
                return false;
            }
        } else if (!USERNAME_REGEX.test(trimmed)) {
            setIdentifierError('Enter a valid email or username (3–20 letters, numbers, or _).');
            return false;
        }
        setIdentifierError('');
        return true;
    };

    const validatePassword = (raw = password) => {
        if (!raw || !raw.trim()) {
            setPasswordError('Please enter your password.');
            return false;
        }
        setPasswordError('');
        return true;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoginError('');
        setAccountNotFound(false);

        const validId = validateIdentifier();
        const validPw = validatePassword();
        if (!validId || !validPw) return;

        setSubmitting(true);
        const result = await loginUser({ identifier: identifier.trim(), password });
        setSubmitting(false);

        if (!result.ok) {
            if (result.code === 'ACCOUNT_NOT_FOUND') {
                setLoginError(result.error);
                setAccountNotFound(true);
                return;
            }

            if (result.code === 'ACCOUNT_SCHEDULED_DELETION') {
                const scheduledDate = result.data?.deletionScheduledFor
                    ? new Date(result.data.deletionScheduledFor).toLocaleDateString(undefined, {
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                      })
                    : 'in 30 days';
                setRestoreModal({
                    identifier: identifier.trim(),
                    email: result.data?.mailid || identifier.trim(),
                    daysRemaining: result.data?.daysRemaining || 30,
                    scheduledDate,
                    busy: false,
                    error: '',
                });
                return;
            }

            setLoginError(result.error);
            return;
        }

        if (result.requiresLoginOtp) {
            setLoginOtpModal({
                challengeId: result.challengeId,
                email: result.mailid,
                purpose: result.purpose || 'login',
                otp: '',
                busy: false,
                status: result.message || `We sent a 6-digit login code to ${result.mailid}.`,
                isError: false,
            });
            showToast('Login code sent!', `Check ${result.mailid} for your 6-digit OTP.`, 'info');
            return;
        }

        showToast('Welcome back!', `Signed in as ${result.user.displayName}`, 'success');
        navigate('/');
    };

    const handleVerifyLoginOtp = async () => {
        if (!loginOtpModal) return;
        const cleanOtp = loginOtpModal.otp.trim();
        if (!/^\d{6}$/.test(cleanOtp)) {
            setLoginOtpModal((prev) => ({
                ...prev,
                status: 'Please enter the exact 6-digit verification code.',
                isError: true,
            }));
            return;
        }

        setLoginOtpModal((prev) => ({
            ...prev,
            busy: true,
            status: 'Verifying code...',
            isError: false,
        }));
        const res = await verifyLoginOtp({
            challengeId: loginOtpModal.challengeId,
            otp: cleanOtp,
        });

        if (!res.ok) {
            if (res.code === 'LOGIN_OTP_EXPIRED') {
                activeChallengeRef.current = '';
                setLoginOtpModal(null);
                setLoginError(res.error);
                return;
            }
            setLoginOtpModal((prev) => ({
                ...prev,
                busy: false,
                status: res.error,
                isError: true,
            }));
            return;
        }

        activeChallengeRef.current = '';
        setLoginOtpModal(null);
        showToast(
            res.restored ? 'Account restored!' : 'Welcome back!',
            res.restored
                ? 'Your scheduled deletion was cancelled. Welcome back!'
                : `Signed in as ${res.user.displayName}`,
            'success'
        );
        navigate('/');
    };

    const handleResendLoginOtp = async () => {
        if (!loginOtpModal) return;
        setLoginOtpModal((prev) => ({
            ...prev,
            busy: true,
            status: 'Sending new verification code...',
            isError: false,
        }));
        const res = await resendLoginOtp(loginOtpModal.challengeId);
        if (!res.ok && res.code === 'LOGIN_OTP_EXPIRED') {
            activeChallengeRef.current = '';
            setLoginOtpModal(null);
            setLoginError(res.error);
            return;
        }
        setLoginOtpModal((prev) => ({
            ...prev,
            busy: false,
            status: res.ok ? res.message : res.error,
            isError: !res.ok,
        }));
    };

    const handleCancelLoginOtp = () => {
        if (loginOtpModal?.challengeId) {
            cancelPendingLogin(loginOtpModal.challengeId);
        }
        activeChallengeRef.current = '';
        setLoginOtpModal(null);
    };

    const handleRestoreAccount = async () => {
        if (!restoreModal) return;
        setRestoreModal((prev) => ({ ...prev, busy: true, error: '' }));
        const res = await restoreScheduledAccount({
            identifier: restoreModal.identifier,
            password,
        });
        if (!res.ok) {
            setRestoreModal((prev) => ({ ...prev, busy: false, error: res.error }));
            return;
        }
        setRestoreModal(null);
        if (res.requiresLoginOtp) {
            setLoginOtpModal({
                challengeId: res.challengeId,
                email: res.mailid,
                purpose: 'restore',
                otp: '',
                busy: false,
                status: res.message || `We sent a 6-digit restore code to ${res.mailid}.`,
                isError: false,
            });
            showToast('Restore code sent!', `Check ${res.mailid} for your 6-digit OTP.`, 'info');
            return;
        }
        showToast('Account restored!', 'Your scheduled deletion was cancelled. Welcome back!', 'success');
        navigate('/');
    };

    const handleSendOtp = async () => {
        const trimmed = resetIdentifier.trim();
        if (!trimmed) {
            setResetStatus({ text: 'Please enter your email address or username.', error: true });
            return;
        }
        if (trimmed.includes('@') && !EMAIL_REGEX.test(trimmed)) {
            setResetStatus({ text: 'Please enter a valid email address.', error: true });
            return;
        }
        setResetBusy(true);
        setResetStatus({ text: 'Sending 6-digit OTP to your email...', error: false });
        const res = await apiRequest('/auth/forgotpassword', {
            method: 'POST',
            auth: false,
            body: { username: trimmed },
        });
        setResetBusy(false);
        if (!res.ok) {
            setResetStatus({ text: res.error || 'Could not send OTP.', error: true });
            return;
        }
        setResetStep(2);
        setResetStatus({
            text: `OTP sent to ${res.data?.mailid || 'your email'}. Enter the 6-digit code and your new password below.`,
            error: false,
        });
    };

    const handleCompleteReset = async () => {
        const cleanOtp = resetOtp.trim();
        if (!/^\d{6}$/.test(cleanOtp)) {
            setResetStatus({ text: 'Please enter the exact 6-digit OTP code.', error: true });
            return;
        }
        if (resetNewPassword.length < MIN_PASSWORD_LENGTH || !resetNewPassword.trim()) {
            setResetStatus({
                text: `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
                error: true,
            });
            return;
        }
        if (resetNewPassword !== resetConfirmPassword) {
            setResetStatus({ text: 'New passwords do not match.', error: true });
            return;
        }
        setResetBusy(true);
        const res = await apiRequest('/auth/reset-password', {
            method: 'POST',
            auth: false,
            body: {
                username: resetIdentifier.trim(),
                otp: cleanOtp,
                newPassword: resetNewPassword,
            },
        });
        setResetBusy(false);
        if (!res.ok) {
            setResetStatus({ text: res.error || 'Password reset failed.', error: true });
            return;
        }
        showToast('Password reset!', 'You can now log in with your new password.', 'success');
        setForgotOpen(false);
        setResetStep(1);
        setResetOtp('');
        setResetNewPassword('');
        setResetConfirmPassword('');
    };

    const goToSignUpWithEmail = () => {
        const trimmed = identifier.trim();
        navigate('/register', {
            state: { prefillEmail: trimmed.includes('@') ? trimmed : '' },
        });
    };

    return (
        <div className="login-page-shell">
            <div className="login-page-container">
                <div className="cafe-brand">
                    <h1>N&amp;A</h1>
                    <p>Study Society</p>
                </div>

                <div className="login-card">
                    <div className="login-tabs">
                        <button type="button" className="login-tab active">
                            Login
                        </button>
                        <button
                            type="button"
                            className="login-tab"
                            onClick={goToSignUpWithEmail}
                        >
                            Sign Up
                        </button>
                    </div>

                    {noticeBanner && (
                        <div className="auth-notice-banner" role="status">
                            <i className="fas fa-circle-info" />
                            <span>{noticeBanner}</span>
                            <button
                                type="button"
                                className="auth-notice-close"
                                aria-label="Dismiss notice"
                                onClick={() => setNoticeBanner('')}
                            >
                                ×
                            </button>
                        </div>
                    )}

                    <form className="login-form" onSubmit={handleSubmit} noValidate>
                        <div className="input-group">
                            <i className="fas fa-envelope" />
                            <input
                                type="text"
                                id="loginEmail"
                                placeholder="Email or username"
                                autoComplete="username"
                                value={identifier}
                                className={identifierError ? 'error' : ''}
                                onBlur={() => validateIdentifier()}
                                onChange={(e) => {
                                    setIdentifier(e.target.value);
                                    setIdentifierError('');
                                    setLoginError('');
                                    setAccountNotFound(false);
                                }}
                            />
                        </div>
                        <span className="field-error">{identifierError}</span>

                        <div className="input-group">
                            <i className="fas fa-lock" />
                            <input
                                type={showPassword ? 'text' : 'password'}
                                id="loginPassword"
                                placeholder="Password"
                                autoComplete="current-password"
                                value={password}
                                className={passwordError ? 'error' : ''}
                                onBlur={() => validatePassword()}
                                onChange={(e) => {
                                    setPassword(e.target.value);
                                    setPasswordError('');
                                    setLoginError('');
                                }}
                            />
                            <button
                                type="button"
                                className="password-toggle"
                                aria-label="Toggle password visibility"
                                onClick={() => setShowPassword((prev) => !prev)}
                            >
                                <i className={`fas ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`} />
                            </button>
                        </div>
                        <span className="field-error">{passwordError}</span>

                        <div className="forgot-link">
                            <button
                                type="button"
                                onClick={() => {
                                    setResetIdentifier(identifier.trim());
                                    setResetStep(1);
                                    setResetOtp('');
                                    setResetNewPassword('');
                                    setResetConfirmPassword('');
                                    setResetStatus({ text: '', error: false });
                                    setForgotOpen(true);
                                }}
                            >
                                Forgot password?
                            </button>
                        </div>

                        <div className="auth-error-message">{loginError}</div>

                        {accountNotFound && (
                            <button
                                type="button"
                                className="auth-inline-cta"
                                onClick={goToSignUpWithEmail}
                            >
                                Create a new account instead →
                            </button>
                        )}

                        <button type="submit" className="auth-submit-btn" disabled={submitting}>
                            {submitting ? 'Logging in...' : 'Log In'}
                        </button>
                    </form>
                </div>
            </div>

            {loginOtpModal && (
                <div
                    className="forgot-modal-overlay"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && !loginOtpModal.busy) {
                            handleCancelLoginOtp();
                        }
                    }}
                >
                    <div className="forgot-modal-card">
                        <h3>
                            {loginOtpModal.purpose === 'restore'
                                ? 'Verify Code to Restore Account'
                                : 'Verify Login Code'}
                        </h3>
                        <p className="modal-subtitle">
                            Enter the 6-digit code sent to <strong>{loginOtpModal.email}</strong>. The code is shown right in your Inbox subject line (check Spam if you don&apos;t see it).
                        </p>
                        <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            className="otp-code-input"
                            placeholder="000000"
                            value={loginOtpModal.otp}
                            onChange={(e) =>
                                setLoginOtpModal((prev) => ({
                                    ...prev,
                                    otp: e.target.value.replace(/\D/g, '').slice(0, 6),
                                }))
                            }
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') handleVerifyLoginOtp();
                            }}
                        />
                        <div className={`forgot-modal-msg${loginOtpModal.isError ? ' error' : ''}`}>
                            {loginOtpModal.status}
                        </div>
                        <button
                            type="button"
                            className="forgot-modal-primary"
                            disabled={loginOtpModal.busy}
                            onClick={handleVerifyLoginOtp}
                        >
                            {loginOtpModal.busy
                                ? 'Verifying...'
                                : loginOtpModal.purpose === 'restore'
                                  ? 'Verify & Restore Account'
                                  : 'Verify & Log In'}
                        </button>
                        <div className="modal-row-actions">
                            <button
                                type="button"
                                className="forgot-modal-secondary"
                                disabled={loginOtpModal.busy}
                                onClick={handleResendLoginOtp}
                            >
                                Resend Code
                            </button>
                            <button
                                type="button"
                                className="forgot-modal-cancel"
                                disabled={loginOtpModal.busy}
                                onClick={handleCancelLoginOtp}
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {restoreModal && (
                <div
                    className="forgot-modal-overlay"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && !restoreModal.busy) setRestoreModal(null);
                    }}
                >
                    <div className="forgot-modal-card">
                        <div className="restore-badge">
                            <i className="fas fa-clock-rotate-left" /> {restoreModal.daysRemaining} day(s) left to restore
                        </div>
                        <h3>Restore Your Account?</h3>
                        <p className="modal-subtitle">
                            Your account (<strong>{restoreModal.email}</strong>) is scheduled for permanent deletion on{' '}
                            <strong>{restoreModal.scheduledDate}</strong>. Verify a 6-digit email code to cancel deletion
                            and restore all your Study Cafe data.
                        </p>
                        {restoreModal.error && (
                            <div className="forgot-modal-msg error">{restoreModal.error}</div>
                        )}
                        <button
                            type="button"
                            className="forgot-modal-primary"
                            disabled={restoreModal.busy}
                            onClick={handleRestoreAccount}
                        >
                            {restoreModal.busy ? 'Sending restore code...' : 'Send Restore OTP'}
                        </button>
                        <button
                            type="button"
                            className="forgot-modal-cancel"
                            disabled={restoreModal.busy}
                            onClick={() => setRestoreModal(null)}
                        >
                            Keep Scheduled for Deletion
                        </button>
                    </div>
                </div>
            )}

            {forgotOpen && (
                <div
                    className="forgot-modal-overlay"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && !resetBusy) setForgotOpen(false);
                    }}
                >
                    <div className="forgot-modal-card">
                        <h3>Reset Password</h3>
                        {resetStep === 1 ? (
                            <>
                                <input
                                    type="text"
                                    placeholder="Your email or username"
                                    value={resetIdentifier}
                                    onChange={(e) => setResetIdentifier(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSendOtp();
                                    }}
                                />
                                <div className={`forgot-modal-msg${resetStatus.error ? ' error' : ''}`}>
                                    {resetStatus.text}
                                </div>
                                <button
                                    type="button"
                                    className="forgot-modal-primary"
                                    disabled={resetBusy}
                                    onClick={handleSendOtp}
                                >
                                    {resetBusy ? 'Sending OTP...' : 'Send 6-Digit OTP'}
                                </button>
                            </>
                        ) : (
                            <>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={6}
                                    className="otp-code-input"
                                    placeholder="6-digit OTP code"
                                    value={resetOtp}
                                    onChange={(e) =>
                                        setResetOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                                    }
                                />
                                <input
                                    type="password"
                                    placeholder="New password (min 8 characters)"
                                    value={resetNewPassword}
                                    onChange={(e) => setResetNewPassword(e.target.value)}
                                />
                                <input
                                    type="password"
                                    placeholder="Confirm new password"
                                    value={resetConfirmPassword}
                                    onChange={(e) => setResetConfirmPassword(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleCompleteReset();
                                    }}
                                />
                                <div className={`forgot-modal-msg${resetStatus.error ? ' error' : ''}`}>
                                    {resetStatus.text}
                                </div>
                                <button
                                    type="button"
                                    className="forgot-modal-primary"
                                    disabled={resetBusy}
                                    onClick={handleCompleteReset}
                                >
                                    {resetBusy ? 'Resetting...' : 'Reset Password'}
                                </button>
                                <div className="modal-row-actions">
                                    <button
                                        type="button"
                                        className="forgot-modal-secondary"
                                        disabled={resetBusy}
                                        onClick={handleSendOtp}
                                    >
                                        Resend OTP
                                    </button>
                                    <button
                                        type="button"
                                        className="forgot-modal-secondary"
                                        disabled={resetBusy}
                                        onClick={() => {
                                            setResetStep(1);
                                            setResetStatus({ text: '', error: false });
                                        }}
                                    >
                                        ← Change email
                                    </button>
                                </div>
                            </>
                        )}
                        <button
                            type="button"
                            className="forgot-modal-cancel"
                            disabled={resetBusy}
                            onClick={() => setForgotOpen(false)}
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
