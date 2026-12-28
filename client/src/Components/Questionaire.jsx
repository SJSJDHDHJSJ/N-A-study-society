import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCafe } from '../context/useCafe';
import './Questionaire.css';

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
    { value: 'mental-resources', label: 'Mental health resources' },
    { value: 'nutrition-guidance', label: 'Nutrition guidance' },
    { value: 'exercise-suggestions', label: 'Exercise suggestions' },
    { value: 'community', label: 'Study community support' },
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

export default function Questionaire() {
    const navigate = useNavigate();
    const { profile, updateProfile, showToast } = useCafe();

    const [step, setStep] = useState(1);
    const [firstName, setFirstName] = useState(profile.firstName || profile.displayName || '');
    const [country, setCountry] = useState(profile.country || '');
    const [birthdate, setBirthdate] = useState(profile.birthdate || '');
    const [gender, setGender] = useState(profile.gender || '');
    const [learningStyle, setLearningStyle] = useState(profile.learningStyle || '');
    const [defaultStudySetup, setDefaultStudySetup] = useState(profile.defaultStudySetup || '');
    const [features, setFeatures] = useState(
        Array.isArray(profile.featurePreferences) ? profile.featurePreferences : []
    );
    const [goalReminders, setGoalReminders] = useState(profile.goalReminders || '');
    const [femalePreference, setFemalePreference] = useState(
        profile.womenHealthOptIn ? 'yes' : ''
    );
    const [message, setMessage] = useState({ text: '', success: false });

    const showWomenHealthField = ['female', 'other', 'prefer-not-to-say'].includes(gender);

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

    const validateStep = (targetStep) => {
        if (targetStep === 1) {
            if (!firstName.trim()) {
                setMessage({ text: 'Please enter your first name or nickname', success: false });
                return false;
            }
            if (!country) {
                setMessage({ text: 'Please select your country', success: false });
                return false;
            }
        }
        if (targetStep === 2) {
            if (!learningStyle) {
                setMessage({ text: 'Please choose a learning style', success: false });
                return false;
            }
            if (!defaultStudySetup) {
                setMessage({ text: 'Please choose a default study setup', success: false });
                return false;
            }
        }
        setMessage({ text: '', success: false });
        return true;
    };

    const handleNext = () => {
        if (!validateStep(step)) return;
        setStep((prev) => Math.min(3, prev + 1));
    };

    const handlePrev = () => {
        setMessage({ text: '', success: false });
        setStep((prev) => Math.max(1, prev - 1));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!validateStep(step)) return;

        const womenHealthOptIn = femalePreference === 'yes';
        const age = calculateAge(birthdate) ?? profile.age ?? null;

        updateProfile({
            firstName: firstName.trim(),
            displayName: firstName.trim(),
            country,
            birthdate,
            gender,
            age,
            learningStyle,
            defaultStudySetup,
            featurePreferences: features,
            goalReminders,
            womenHealthOptIn,
            usePeriodTracker: womenHealthOptIn,
            womenHealthDashboard: womenHealthOptIn ? 'show' : 'hide',
            profileCompleted: true,
            completedAt: new Date().toISOString(),
            onboardingVersion: 2,
        });

        localStorage.setItem('selectedPlatform', 'study');
        setMessage({ text: 'Profile complete. Redirecting...', success: true });
        showToast('Setup saved', 'Welcome to your personalized Study Cafe!', 'success');
        window.setTimeout(() => navigate('/'), 500);
    };

    return (
        <div className="questionnaire-page-shell">
            <div className="questionnaire-container">
                <div className="questionnaire-header">
                    <h1>
                        <i className="fas fa-mug-hot" /> Set up Study Cafe
                    </h1>
                    <p>A quick setup so your dashboard feels like yours.</p>
                </div>

                <div className="questionnaire-back-button">
                    <button type="button" onClick={() => navigate('/options')}>
                        <i className="fas fa-arrow-left" /> Back to Options
                    </button>
                </div>

                <div className="questionnaire-progress-bar">
                    <div className={`progress-step${step === 1 ? ' active' : ''}`}>1. Profile</div>
                    <div className={`progress-step${step === 2 ? ' active' : ''}`}>2. Study Style</div>
                    <div className={`progress-step${step === 3 ? ' active' : ''}`}>3. Preferences</div>
                </div>

                <div className="questionnaire-form-card">
                    <form onSubmit={handleSubmit}>
                        {step === 1 && (
                            <section className="questionnaire-section">
                                <h3>
                                    <i className="fas fa-user-circle" /> Profile
                                </h3>
                                <div className="questionnaire-field">
                                    <label htmlFor="firstName">First name / nickname</label>
                                    <input
                                        type="text"
                                        id="firstName"
                                        placeholder="What should we call you?"
                                        value={firstName}
                                        onChange={(e) => setFirstName(e.target.value)}
                                    />
                                </div>
                                <div className="questionnaire-field">
                                    <label htmlFor="country">Country / region</label>
                                    <select
                                        id="country"
                                        value={country}
                                        onChange={(e) => setCountry(e.target.value)}
                                    >
                                        <option value="">Select your country</option>
                                        {COUNTRIES.map((item) => (
                                            <option key={item} value={item}>
                                                {item}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="questionnaire-field">
                                    <label htmlFor="birthdateInput">Birthdate (optional)</label>
                                    <input
                                        type="date"
                                        id="birthdateInput"
                                        max="2012-12-31"
                                        value={birthdate}
                                        onChange={(e) => setBirthdate(e.target.value)}
                                    />
                                </div>
                                <div className="questionnaire-field">
                                    <label htmlFor="genderInput">Gender (optional)</label>
                                    <select
                                        id="genderInput"
                                        value={gender}
                                        onChange={(e) => setGender(e.target.value)}
                                    >
                                        <option value="">Select gender</option>
                                        <option value="male">Male</option>
                                        <option value="female">Female</option>
                                        <option value="other">Other</option>
                                        <option value="prefer-not-to-say">Prefer not to say</option>
                                    </select>
                                </div>
                            </section>
                        )}

                        {step === 2 && (
                            <section className="questionnaire-section">
                                <h3>
                                    <i className="fas fa-laptop" /> Study Style
                                </h3>
                                <div className="questionnaire-field">
                                    <label htmlFor="learningStyle">
                                        Which learning style helps you most?
                                    </label>
                                    <select
                                        id="learningStyle"
                                        value={learningStyle}
                                        onChange={(e) => setLearningStyle(e.target.value)}
                                    >
                                        <option value="">Select...</option>
                                        <option value="visual">Visual diagrams and colors</option>
                                        <option value="auditory">Listening and discussion</option>
                                        <option value="reading-writing">
                                            Reading and rewriting notes
                                        </option>
                                        <option value="kinesthetic">
                                            Practice, movement, and examples
                                        </option>
                                        <option value="mixed">A mix depending on the subject</option>
                                    </select>
                                </div>
                                <div className="questionnaire-field">
                                    <label htmlFor="defaultStudySetup">
                                        Preferred default study setup
                                    </label>
                                    <select
                                        id="defaultStudySetup"
                                        value={defaultStudySetup}
                                        onChange={(e) => setDefaultStudySetup(e.target.value)}
                                    >
                                        <option value="">Select...</option>
                                        <option value="quiet-deep-work">Quiet deep work</option>
                                        <option value="pomodoro-notes">Pomodoro + notes</option>
                                        <option value="music-review">Music + review</option>
                                        <option value="body-doubling">Body doubling / voice room</option>
                                    </select>
                                </div>
                            </section>
                        )}

                        {step === 3 && (
                            <section className="questionnaire-section">
                                <h3>
                                    <i className="fas fa-sliders" /> Preferences
                                </h3>
                                <p className="questionnaire-hint">
                                    Pick the tools you care about. Deeper health and wellness details can
                                    be added later from setup cards.
                                </p>
                                <div className="questionnaire-options-grid">
                                    {FEATURE_OPTIONS.map((opt) => (
                                        <label key={opt.value} className="questionnaire-option-item">
                                            <input
                                                type="checkbox"
                                                checked={features.includes(opt.value)}
                                                onChange={() => toggleFeature(opt.value)}
                                            />
                                            <span>{opt.label}</span>
                                        </label>
                                    ))}
                                </div>
                                <div className="questionnaire-field">
                                    <label htmlFor="goalReminders">
                                        Would you like goal reminders?
                                    </label>
                                    <select
                                        id="goalReminders"
                                        value={goalReminders}
                                        onChange={(e) => setGoalReminders(e.target.value)}
                                    >
                                        <option value="">Select...</option>
                                        <option value="yes">Yes</option>
                                        <option value="no">No</option>
                                        <option value="maybe">Maybe</option>
                                    </select>
                                </div>
                                {showWomenHealthField && (
                                    <div className="questionnaire-field">
                                        <label htmlFor="femalePreference">
                                            Do you want women&apos;s health or period tracking features?
                                        </label>
                                        <select
                                            id="femalePreference"
                                            value={femalePreference}
                                            onChange={(e) => setFemalePreference(e.target.value)}
                                        >
                                            <option value="">Select...</option>
                                            <option value="yes">Yes, add them to my setup cards</option>
                                            <option value="no">No, skip them for now</option>
                                        </select>
                                    </div>
                                )}
                            </section>
                        )}

                        <div className={`questionnaire-message${message.success ? ' success' : ''}`}>
                            {message.text}
                        </div>

                        <div className="questionnaire-nav-buttons">
                            <button
                                type="button"
                                className="q-btn"
                                onClick={handlePrev}
                                disabled={step === 1}
                            >
                                Previous
                            </button>
                            {step < 3 ? (
                                <button type="button" className="q-btn primary" onClick={handleNext}>
                                    Next
                                </button>
                            ) : (
                                <button type="submit" className="q-btn primary">
                                    Complete Profile
                                </button>
                            )}
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}
