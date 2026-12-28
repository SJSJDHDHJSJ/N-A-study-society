import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCafe } from '../context/useCafe';
import { API_BASE } from '../config/api';
import './Registration.css';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
const MIN_PASSWORD_LENGTH = 8;

function getMaxEligibleDob() {
    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - 13);
    return cutoff.toISOString().split('T')[0];
}

function sendCancelSignupBeacon(email) {
    if (!email) return;
    try {
        const blob = new Blob([JSON.stringify({ email })], { type: 'text/plain' });
        if (navigator.sendBeacon) {
            navigator.sendBeacon(`${API_BASE}/auth/cancel-pending-signup`, blob);
        }
    } catch {
        // ignore beacon errors
    }
}

export default function Registration() {
    const navigate = useNavigate();
    const location = useLocation();
    const {
        registerUser,
        verifyEmailOtp,
        resendVerificationOtp,
        cancelPendingSignup,
        showToast,
    } = useCafe();

    const [maxDob] = useState(getMaxEligibleDob);
    const [email, setEmail] = useState(() => location.state?.prefillEmail || '');
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [dob, setDob] = useState('');
    const [gender, setGender] = useState('');
    const [ageVerified, setAgeVerified] = useState(false);

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);

    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // Step 2: 6-digit email verification state (account is NOT stored until verified!)
    const [pendingEmail, setPendingEmail] = useState('');
    const [otpCode, setOtpCode] = useState('');
    const [otpStatus, setOtpStatus] = useState({ text: '', error: false });
    const [verifyingOtp, setVerifyingOtp] = useState(false);
    const pendingEmailRef = useRef('');

    useEffect(() => {
        pendingEmailRef.current = pendingEmail;
    }, [pendingEmail]);

    // If user closes the tab, refreshes, or leaves before completing OTP verification,
    // immediately cancel the temporary pending signup so nothing is kept.
    useEffect(() => {
        const handleBeforeUnload = () => {
            if (pendingEmailRef.current) {
                sendCancelSignupBeacon(pendingEmailRef.current);
            }
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
            if (pendingEmailRef.current) {
                sendCancelSignupBeacon(pendingEmailRef.current);
            }
        };
    }, []);

    const validateField = (name, value) => {
        if (name === 'email') {
            const trimmed = value.trim();
            if (!trimmed) return 'Email address is required.';
            if (!EMAIL_REGEX.test(trimmed)) {
                return 'Please enter a valid email address (e.g. name@example.com).';
            }
        }
        if (name === 'username') {
            const trimmed = value.trim();
            if (!trimmed) return 'Username is required.';
            if (!USERNAME_REGEX.test(trimmed)) {
                return 'Use 3–20 letters, numbers, or underscores only (no spaces).';
            }
        }
        if (name === 'password') {
            if (!value || !value.trim()) return 'Password is required.';
            if (value.length < MIN_PASSWORD_LENGTH) {
                return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
            }
        }
        if (name === 'confirmPassword') {
            if (!value) return 'Please confirm your password.';
            if (value !== password) return 'Passwords do not match.';
        }
        if (name === 'dob' && value) {
            if (value > maxDob) {
                return 'You must be at least 13 years old to register.';
            }
        }
        return '';
    };

    const handleBlur = (name, value) => {
        setErrors((prev) => ({ ...prev, [name]: validateField(name, value) }));
    };

    const clearError = (name) => {
        setErrors((prev) => ({ ...prev, [name]: '' }));
        setFormError('');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const nextErrors = {
            email: validateField('email', email),
            username: validateField('username', username),
            password: validateField('password', password),
            confirmPassword: validateField('confirmPassword', confirmPassword),
            dob: validateField('dob', dob),
        };
        setErrors(nextErrors);

        if (Object.values(nextErrors).some(Boolean)) {
            setFormError('Please fix the highlighted fields above.');
            return;
        }
        if (!ageVerified) {
            setFormError('Please confirm that you are at least 13 years old.');
            return;
        }

        setSubmitting(true);
        const result = await registerUser({
            email: email.trim(),
            username: username.trim(),
            password,
            dob,
            gender,
        });
        setSubmitting(false);

        if (!result.ok) {
            if (result.code === 'EMAIL_EXISTS') {
                const msg = result.error || 'An account with this email already exists. Please log in.';
                showToast('Account already exists', msg, 'info');
                navigate('/login', {
                    state: { prefillEmail: email.trim(), notice: msg },
                });
                return;
            }
            if (result.code === 'USERNAME_EXISTS') {
                setErrors((prev) => ({ ...prev, username: result.error }));
            }
            setFormError(result.error);
            return;
        }

        setPendingEmail(result.mailid);
        setOtpCode('');
        setOtpStatus({
            text:
                result.message ||
                `We sent a 6-digit verification code to ${result.mailid}. Your account will only be saved after verification.`,
            error: false,
        });
        showToast('Verification code sent!', `Check ${result.mailid} for your 6-digit OTP.`, 'info');
    };

    const handleVerifyOtp = async (e) => {
        e.preventDefault();
        const cleanOtp = otpCode.trim();
        if (!/^\d{6}$/.test(cleanOtp)) {
            setOtpStatus({ text: 'Please enter the exact 6-digit verification code.', error: true });
            return;
        }
        setVerifyingOtp(true);
        setOtpStatus({ text: 'Verifying your email...', error: false });
        const result = await verifyEmailOtp({ identifier: pendingEmail, otp: cleanOtp });
        setVerifyingOtp(false);

        if (!result.ok) {
            if (result.code === 'SIGNUP_SESSION_EXPIRED') {
                pendingEmailRef.current = '';
                setPendingEmail('');
                setOtpCode('');
                setFormError(result.error);
                return;
            }
            setOtpStatus({ text: result.error, error: true });
            return;
        }

        pendingEmailRef.current = '';
        showToast('Account verified!', 'Choose your workspace to continue.', 'success');
        navigate('/options');
    };

    const handleResendCode = async () => {
        setVerifyingOtp(true);
        const result = await resendVerificationOtp(pendingEmail);
        setVerifyingOtp(false);
        if (!result.ok && result.code === 'SIGNUP_SESSION_EXPIRED') {
            pendingEmailRef.current = '';
            setPendingEmail('');
            setOtpCode('');
            setFormError(result.error);
            return;
        }
        setOtpStatus({
            text: result.ok ? result.message : result.error,
            error: !result.ok,
        });
    };

    const handleCancelVerification = () => {
        const emailToCancel = pendingEmail;
        pendingEmailRef.current = '';
        setPendingEmail('');
        setOtpCode('');
        setOtpStatus({ text: '', error: false });
        if (emailToCancel) {
            cancelPendingSignup(emailToCancel);
        }
    };

    return (
        <div className="register-page-shell">
            <div className="register-page-container">
                <div className="cafe-brand">
                    <h1>N&amp;A</h1>
                    <p>Study Society</p>
                </div>

                <div className="register-card">
                    {pendingEmail ? (
                        <form className="verification-panel" onSubmit={handleVerifyOtp} noValidate>
                            <div className="status-icon">
                                <i className="fas fa-envelope-open-text" />
                            </div>
                            <h2 className="verify-heading">Verify your email</h2>
                            <p className="verify-email-chip">{pendingEmail}</p>
                            <p className={`verify-message${otpStatus.error ? ' error' : ''}`}>
                                {otpStatus.text}
                            </p>
                            <p className="verify-spam-hint">
                                Your 6-digit code appears right in the email subject line in your Inbox. If you leave before verifying, your details won&apos;t be saved.
                            </p>

                            <div className="otp-input-wrap">
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    maxLength={6}
                                    placeholder="000000"
                                    value={otpCode}
                                    onChange={(e) => {
                                        setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                                        if (otpStatus.error) setOtpStatus({ text: '', error: false });
                                    }}
                                />
                            </div>

                            <button
                                type="submit"
                                className="register-submit-btn"
                                disabled={verifyingOtp}
                            >
                                {verifyingOtp ? 'Verifying...' : 'Verify Email & Create Account'}
                            </button>

                            <div className="verify-secondary-actions">
                                <button
                                    type="button"
                                    className="verify-secondary-btn"
                                    disabled={verifyingOtp}
                                    onClick={handleResendCode}
                                >
                                    Resend Code
                                </button>
                                <button
                                    type="button"
                                    className="verify-secondary-btn"
                                    disabled={verifyingOtp}
                                    onClick={handleCancelVerification}
                                >
                                    ← Cancel &amp; Edit
                                </button>
                            </div>
                        </form>
                    ) : (
                        <>
                            <div className="register-tabs">
                                <button
                                    type="button"
                                    className="register-tab"
                                    onClick={() =>
                                        navigate('/login', {
                                            state: { prefillEmail: email.trim() },
                                        })
                                    }
                                >
                                    Login
                                </button>
                                <button type="button" className="register-tab active">
                                    Sign Up
                                </button>
                            </div>

                            <form className="register-form" onSubmit={handleSubmit} noValidate>
                                <div className="input-group">
                                    <i className="fas fa-envelope" />
                                    <input
                                        type="email"
                                        id="signupEmail"
                                        placeholder="Email address"
                                        autoComplete="email"
                                        value={email}
                                        className={errors.email ? 'error' : ''}
                                        onBlur={() => handleBlur('email', email)}
                                        onChange={(e) => {
                                            setEmail(e.target.value);
                                            clearError('email');
                                        }}
                                    />
                                </div>
                                <span className="field-error">{errors.email || ''}</span>

                                <div className="input-group">
                                    <i className="fas fa-user" />
                                    <input
                                        type="text"
                                        id="signupUsername"
                                        placeholder="Username (3–20 letters, numbers, _)"
                                        autoComplete="username"
                                        value={username}
                                        className={errors.username ? 'error' : ''}
                                        onBlur={() => handleBlur('username', username)}
                                        onChange={(e) => {
                                            setUsername(e.target.value);
                                            clearError('username');
                                        }}
                                    />
                                </div>
                                <span className="field-error">{errors.username || ''}</span>

                                <div className="input-group">
                                    <i className="fas fa-lock" />
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        id="signupPassword"
                                        placeholder="Password (min 8 characters)"
                                        autoComplete="new-password"
                                        value={password}
                                        className={errors.password ? 'error' : ''}
                                        onBlur={() => handleBlur('password', password)}
                                        onChange={(e) => {
                                            const next = e.target.value;
                                            setPassword(next);
                                            clearError('password');
                                            if (confirmPassword && next === confirmPassword) {
                                                clearError('confirmPassword');
                                            }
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
                                <span className="field-error">{errors.password || ''}</span>

                                <div className="input-group">
                                    <i className="fas fa-lock" />
                                    <input
                                        type={showConfirmPassword ? 'text' : 'password'}
                                        id="signupConfirmPassword"
                                        placeholder="Confirm Password"
                                        autoComplete="new-password"
                                        value={confirmPassword}
                                        className={errors.confirmPassword ? 'error' : ''}
                                        onBlur={() => handleBlur('confirmPassword', confirmPassword)}
                                        onChange={(e) => {
                                            setConfirmPassword(e.target.value);
                                            clearError('confirmPassword');
                                        }}
                                    />
                                    <button
                                        type="button"
                                        className="password-toggle"
                                        aria-label="Toggle confirm password visibility"
                                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                                    >
                                        <i
                                            className={`fas ${
                                                showConfirmPassword ? 'fa-eye-slash' : 'fa-eye'
                                            }`}
                                        />
                                    </button>
                                </div>
                                <span className="field-error">{errors.confirmPassword || ''}</span>

                                <div className="input-group">
                                    <i className="fas fa-calendar" />
                                    <input
                                        type="date"
                                        id="signupDob"
                                        max={maxDob}
                                        value={dob}
                                        className={errors.dob ? 'error' : ''}
                                        onBlur={() => handleBlur('dob', dob)}
                                        onChange={(e) => {
                                            setDob(e.target.value);
                                            clearError('dob');
                                        }}
                                    />
                                </div>
                                <span className="field-error">{errors.dob || ''}</span>

                                <div className="input-group">
                                    <i className="fas fa-venus-mars" />
                                    <select
                                        id="signupGender"
                                        value={gender}
                                        onChange={(e) => setGender(e.target.value)}
                                    >
                                        <option value="">Select Gender (optional)</option>
                                        <option value="male">Male</option>
                                        <option value="female">Female</option>
                                        <option value="other">Other</option>
                                        <option value="prefer-not-to-say">Prefer not to say</option>
                                    </select>
                                </div>

                                <label className="age-check">
                                    <input
                                        type="checkbox"
                                        id="ageVerify"
                                        checked={ageVerified}
                                        onChange={(e) => {
                                            setAgeVerified(e.target.checked);
                                            setFormError('');
                                        }}
                                    />
                                    <span>I confirm that I am at least 13 years old</span>
                                </label>

                                <div className="register-error">{formError}</div>
                                <button type="submit" className="register-submit-btn" disabled={submitting}>
                                    {submitting ? 'Sending Verification Code...' : 'Send Verification Code'}
                                </button>
                            </form>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
