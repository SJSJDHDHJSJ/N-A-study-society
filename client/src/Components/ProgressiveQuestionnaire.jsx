import { useState } from 'react';
import { useCafe } from '../context/useCafe';
import './ProgressiveQuestionnaire.css';

const COUNTRIES = [
    'United States',
    'United Kingdom',
    'Canada',
    'Australia',
    'India',
    'Germany',
    'France',
    'Japan',
    'Brazil',
    'Other',
];

const FEATURE_OPTIONS = [
    { value: 'habit-tracking', label: 'Habit tracking' },
    { value: 'mental-resources', label: 'Mental health & journals' },
    { value: 'nutrition-guidance', label: 'Nutrition & meal scanner' },
    { value: 'exercise-suggestions', label: 'Treadmill & movement' },
    { value: 'community', label: 'Study community & voice' },
    { value: 'all', label: 'All of the above' },
];

function calculateAge(birthdate) {
    if (!birthdate) return null;
    const birth = new Date(birthdate);
    if (Number.isNaN(birth.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) age -= 1;
    return age;
}

export default function ProgressiveQuestionnaire() {
    const { profile, updateProfile, showToast } = useCafe();

    const [minimized, setMinimized] = useState(
        () => sessionStorage.getItem('studyCafeSetupMinimized') === 'true'
    );
    const [step, setStep] = useState(() => {
        if (profile?.learningStyle && profile?.defaultStudySetup) return 3;
        if (profile?.firstName && profile?.country) return 2;
        return 1;
    });

    const [firstName, setFirstName] = useState(
        () => profile?.firstName || profile?.displayName || ''
    );
    const [country, setCountry] = useState(() => profile?.country || '');
    const [birthdate, setBirthdate] = useState(() => profile?.birthdate || '');
    const [gender, setGender] = useState(() => profile?.gender || '');
    const [learningStyle, setLearningStyle] = useState(() => profile?.learningStyle || '');
    const [defaultStudySetup, setDefaultStudySetup] = useState(
        () => profile?.defaultStudySetup || ''
    );
    const [features, setFeatures] = useState(() =>
        Array.isArray(profile?.featurePreferences) ? profile.featurePreferences : []
    );
    const [goalReminders, setGoalReminders] = useState(() => profile?.goalReminders || '');
    const [femalePreference, setFemalePreference] = useState(() =>
        profile?.womenHealthOptIn ? 'yes' : ''
    );
    const [errorText, setErrorText] = useState('');

    if (!profile || profile.profileCompleted) return null;

    const showWomenHealthField = ['female', 'other', 'prefer-not-to-say'].includes(gender);

    const toggleMinimized = (next) => {
        setMinimized(next);
        try {
            sessionStorage.setItem('studyCafeSetupMinimized', String(next));
        } catch {
            // ignore
        }
    };

    const toggleFeature = (value) => {
        if (value === 'all') {
            setFeatures((prev) =>
                prev.includes('all') ? [] : FEATURE_OPTIONS.map((item) => item.value)
            );
            return;
        }
        setFeatures((prev) => {
            const exists = prev.includes(value);
            const next = exists ? prev.filter((item) => item !== value) : [...prev, value];
            return next.filter((item) => item !== 'all');
        });
    };

    const handleSaveStep1 = () => {
        if (!firstName.trim()) {
            setErrorText('Please enter your first name or nickname.');
            return;
        }
        if (!country) {
            setErrorText('Please select your country.');
            return;
        }
        setErrorText('');
        updateProfile({
            firstName: firstName.trim(),
            displayName: firstName.trim(),
            country,
            birthdate,
            age: calculateAge(birthdate),
            gender,
            platform: 'study',
        });
        setStep(2);
    };

    const handleSaveStep2 = () => {
        if (!learningStyle) {
            setErrorText('Please choose your learning style.');
            return;
        }
        if (!defaultStudySetup) {
            setErrorText('Please choose a default study setup.');
            return;
        }
        setErrorText('');
        updateProfile({
            learningStyle,
            defaultStudySetup,
        });
        setStep(3);
    };

    const handleFinish = () => {
        setErrorText('');
        const useCycleTools = showWomenHealthField && femalePreference === 'yes';
        updateProfile({
            firstName: firstName.trim() || profile.firstName,
            displayName: firstName.trim() || profile.displayName,
            country: country || profile.country,
            birthdate: birthdate || profile.birthdate,
            age: calculateAge(birthdate || profile.birthdate),
            gender: gender || profile.gender,
            learningStyle: learningStyle || profile.learningStyle,
            defaultStudySetup: defaultStudySetup || profile.defaultStudySetup,
            featurePreferences: features,
            goalReminders,
            womenHealthOptIn: useCycleTools,
            usePeriodTracker: useCycleTools,
            womenHealthDashboard: useCycleTools ? 'show' : 'hide',
            profileCompleted: true,
            completedAt: new Date().toISOString(),
        });
        showToast('Profile setup complete!', 'Welcome to your personalized Study Cafe.', 'success');
    };

    if (minimized) {
        return (
            <div className="pq-minimized-bar">
                <span>
                    <i className="fas fa-sparkles" /> Personalize your Study Cafe · Step {step} of 3
                </span>
                <button
                    type="button"
                    className="pq-btn primary"
                    onClick={() => toggleMinimized(false)}
                >
                    Resume setup
                </button>
            </div>
        );
    }

    return (
        <section className="pq-card" aria-label="Progressive onboarding setup">
            <div className="pq-head">
                <div>
                    <span className="pq-step-pill">Quick Setup · Step {step} of 3</span>
                    <h3>Tailor Study Cafe to your rhythm</h3>
                </div>
                <button
                    type="button"
                    className="pq-btn ghost"
                    onClick={() => toggleMinimized(true)}
                >
                    Finish later
                </button>
            </div>

            <div className="pq-progress-track">
                <div className="pq-progress-fill" style={{ width: `${(step / 3) * 100}%` }} />
            </div>

            {step === 1 && (
                <div className="pq-grid">
                    <label className="pq-field">
                        First name or nickname *
                        <input
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                            placeholder="What should we call you?"
                        />
                    </label>
                    <label className="pq-field">
                        Country *
                        <select value={country} onChange={(e) => setCountry(e.target.value)}>
                            <option value="">Select country</option>
                            {COUNTRIES.map((c) => (
                                <option key={c} value={c}>
                                    {c}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="pq-field">
                        Birthdate
                        <input
                            type="date"
                            value={birthdate}
                            onChange={(e) => setBirthdate(e.target.value)}
                        />
                    </label>
                    <label className="pq-field">
                        Gender
                        <select value={gender} onChange={(e) => setGender(e.target.value)}>
                            <option value="">Select</option>
                            <option value="female">Female</option>
                            <option value="male">Male</option>
                            <option value="other">Other</option>
                            <option value="prefer-not-to-say">Prefer not to say</option>
                        </select>
                    </label>
                </div>
            )}

            {step === 2 && (
                <div className="pq-grid">
                    <label className="pq-field">
                        Learning style *
                        <select
                            value={learningStyle}
                            onChange={(e) => setLearningStyle(e.target.value)}
                        >
                            <option value="">Select learning style</option>
                            <option value="visual">Visual (diagrams, mind maps)</option>
                            <option value="auditory">Auditory (lectures, discussion)</option>
                            <option value="kinesthetic">Kinesthetic (hands-on, active)</option>
                            <option value="reading-writing">Reading / Writing (notes, lists)</option>
                            <option value="mixed">Mixed / Balanced</option>
                        </select>
                    </label>
                    <label className="pq-field">
                        Default focus timer *
                        <select
                            value={defaultStudySetup}
                            onChange={(e) => setDefaultStudySetup(e.target.value)}
                        >
                            <option value="">Select study setup</option>
                            <option value="pomodoro-25">Pomodoro (25/5)</option>
                            <option value="deep-work-50">Deep work (50/10)</option>
                            <option value="flowmodoro">Flowmodoro</option>
                            <option value="flexible">Flexible / No timer</option>
                        </select>
                    </label>
                </div>
            )}

            {step === 3 && (
                <div className="pq-step3">
                    <div className="pq-chips-wrap">
                        <span className="pq-label">What would you like to prioritize?</span>
                        <div className="pq-chips">
                            {FEATURE_OPTIONS.map((opt) => {
                                const active = features.includes(opt.value);
                                return (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        className={`pq-chip${active ? ' active' : ''}`}
                                        onClick={() => toggleFeature(opt.value)}
                                    >
                                        {opt.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    <div className="pq-grid">
                        <label className="pq-field">
                            Daily goal reminders
                            <select
                                value={goalReminders}
                                onChange={(e) => setGoalReminders(e.target.value)}
                            >
                                <option value="">Select</option>
                                <option value="yes">Yes, gentle nudges</option>
                                <option value="no">No thanks</option>
                            </select>
                        </label>
                        {showWomenHealthField && (
                            <label className="pq-field">
                                Enable Cycle Tools in Physical Health?
                                <select
                                    value={femalePreference}
                                    onChange={(e) => setFemalePreference(e.target.value)}
                                >
                                    <option value="">Select</option>
                                    <option value="yes">Yes, enable Cycle Tools</option>
                                    <option value="no">No, keep hidden</option>
                                </select>
                            </label>
                        )}
                    </div>
                </div>
            )}

            {errorText && <p className="pq-error">{errorText}</p>}

            <div className="pq-actions">
                {step > 1 && (
                    <button
                        type="button"
                        className="pq-btn ghost"
                        onClick={() => {
                            setErrorText('');
                            setStep((s) => Math.max(1, s - 1));
                        }}
                    >
                        Back
                    </button>
                )}
                {step === 1 && (
                    <button type="button" className="pq-btn primary" onClick={handleSaveStep1}>
                        Save &amp; Continue
                    </button>
                )}
                {step === 2 && (
                    <button type="button" className="pq-btn primary" onClick={handleSaveStep2}>
                        Save &amp; Continue
                    </button>
                )}
                {step === 3 && (
                    <button type="button" className="pq-btn primary" onClick={handleFinish}>
                        Complete Setup
                    </button>
                )}
            </div>
        </section>
    );
}
