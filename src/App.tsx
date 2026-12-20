import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { FullPageSpinner } from './components/ui';
import { AuthProvider, useAuth } from './lib/auth';
import CreateLeague from './pages/CreateLeague';
import GoalLab from './pages/GoalLab';
import Goals from './pages/Goals';
import Home from './pages/Home';
import Join from './pages/Join';
import League from './pages/League';
import Me from './pages/Me';
import ProfileSetup from './pages/ProfileSetup';
import SignIn from './pages/SignIn';

function Gate() {
  const { session, profile } = useAuth();

  if (session === undefined) return <FullPageSpinner />;

  // Signed out: invite previews are public, everything else asks you to sign in.
  if (session === null) {
    return (
      <Routes>
        <Route path="/join/:code" element={<Join />} />
        <Route path="*" element={<SignIn />} />
      </Routes>
    );
  }

  if (profile === undefined) return <FullPageSpinner />;
  if (profile === null) return <ProfileSetup />;

  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/league/new" element={<CreateLeague />} />
      <Route path="/league/:id" element={<League />} />
      <Route path="/join" element={<Join />} />
      <Route path="/join/:code" element={<Join />} />
      <Route path="/goals" element={<Goals />} />
      <Route path="/goals/:templateId" element={<GoalLab />} />
      <Route path="/me" element={<Me />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </HashRouter>
  );
}
