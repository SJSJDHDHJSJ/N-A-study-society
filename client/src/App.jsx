import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import CafeProvider from './context/CafeContext';
import { useCafe } from './context/useCafe';
import CafeLayout from './Components/CafeLayout';
import Home from './Components/Home';
import Login from './Components/Login';
import Registration from './Components/Registration';
import Options from './Components/Options';
import Questionaire from './Components/Questionaire';
import Timetable from './Components/Timetable';
import Notes from './Components/Notes';
import Voicechat from './Components/Voicechat';
import Physicalhealth from './Components/Physicalhealth';
import Mentalhealth from './Components/Mentalhealth';
import Profilesettings from './Components/Profilesettings';
import './styles/autumnTheme.css';
import './styles/themePalettes.css';

function ProtectedRoute({ children }) {
    const { isAuthenticated } = useCafe();
    if (!isAuthenticated) {
        return <Navigate to="/login" replace />;
    }
    return children;
}

function PublicAuthRoute({ children }) {
    const { isAuthenticated } = useCafe();
    if (isAuthenticated) {
        return <Navigate to="/" replace />;
    }
    return children;
}

export default function App() {
    return (
        <BrowserRouter>
            <CafeProvider>
                <Routes>
                    <Route path="/login" element={<PublicAuthRoute><Login /></PublicAuthRoute>} />
                    <Route path="/register" element={<PublicAuthRoute><Registration /></PublicAuthRoute>} />

                    <Route path="/options" element={<ProtectedRoute><Options /></ProtectedRoute>} />
                    <Route path="/questionnaire" element={<ProtectedRoute><Questionaire /></ProtectedRoute>} />

                    {/* Persistent CafeLayout route: keeps YouTube Discover player, ambient audio & sidebar alive across all tabs */}
                    <Route element={<ProtectedRoute><CafeLayout /></ProtectedRoute>}>
                        <Route path="/" element={<Home />} />
                        <Route path="/home" element={<Navigate to="/" replace />} />
                        <Route path="/timetable" element={<Timetable />} />
                        <Route path="/notes" element={<Notes />} />
                        <Route path="/voice-chat" element={<Voicechat />} />
                        <Route path="/physical-health" element={<Physicalhealth />} />
                        <Route path="/mental-health" element={<Mentalhealth />} />
                        <Route path="/profile-settings" element={<Profilesettings />} />
                    </Route>

                    <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
            </CafeProvider>
        </BrowserRouter>
    );
}
