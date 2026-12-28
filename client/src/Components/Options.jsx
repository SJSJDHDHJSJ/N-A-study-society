import { useNavigate } from 'react-router-dom';
import CafeIcon from './CafeIcons';
import { useCafe } from '../context/useCafe';
import './Options.css';

export default function Options() {
    const navigate = useNavigate();
    const { profile, updateProfile } = useCafe();

    const handleSelectStudyCafe = () => {
        localStorage.setItem('selectedPlatform', 'study');
        updateProfile({ platform: 'study', platformSelectedAt: new Date().toISOString() });
        if (profile?.profileCompleted) {
            navigate('/');
        } else {
            navigate('/questionnaire');
        }
    };

    return (
        <div className="options-page-shell">
            <div className="options-container">
                <div className="options-header">
                    <img
                        className="options-brand-logo"
                        src="/brand/n-and-a-study-society.png"
                        alt="N&A Study Society"
                    />
                    <h1>N&amp;A</h1>
                    <p>Choose your workspace to continue</p>
                </div>

                <div className="options-grid">
                    <div
                        className="option-card active"
                        role="button"
                        tabIndex={0}
                        onClick={handleSelectStudyCafe}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleSelectStudyCafe();
                            }
                        }}
                    >
                        <div className="option-icon">
                            <CafeIcon name="grad-cap" />
                        </div>
                        <h2>Study Cafe</h2>
                        <p>
                            Your personalized study companion with productivity tools, notes, timers,
                            and wellness tracking.
                        </p>
                        <ul className="feature-list">
                            <li>
                                <i className="fas fa-check-circle" /> Smart timetable &amp; routine
                                planner
                            </li>
                            <li>
                                <i className="fas fa-check-circle" /> AI study assistant
                            </li>
                            <li>
                                <i className="fas fa-check-circle" /> Voice study rooms with friends
                            </li>
                            <li>
                                <i className="fas fa-check-circle" /> Period &amp; wellness tracker
                            </li>
                            <li>
                                <i className="fas fa-check-circle" /> Notes with bookshelf
                            </li>
                        </ul>
                        <div className="study-badge">Available Now</div>
                    </div>

                    <div className="option-card disabled" aria-disabled="true">
                        <div className="option-icon">
                            <CafeIcon name="briefcase" />
                        </div>
                        <h2>Work Cafe</h2>
                        <p>
                            Professional productivity suite for remote workers, freelancers, and teams.
                        </p>
                        <ul className="feature-list">
                            <li>
                                <i className="fas fa-clock gray" /> Project management
                            </li>
                            <li>
                                <i className="fas fa-clock gray" /> Team collaboration
                            </li>
                            <li>
                                <i className="fas fa-clock gray" /> Time tracking &amp; invoicing
                            </li>
                            <li>
                                <i className="fas fa-clock gray" /> Client management
                            </li>
                        </ul>
                        <div className="coming-soon-badge">Coming Soon</div>
                    </div>
                </div>

                <div className="options-back-button">
                    <button type="button" onClick={() => navigate('/login')}>
                        <i className="fas fa-arrow-left" /> Back to Login
                    </button>
                </div>
            </div>
        </div>
    );
}
