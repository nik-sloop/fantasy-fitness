import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { FullPageSpinner } from './components/ui';
import { AuthProvider, useAuth } from './lib/auth';
import CreateLeague from './pages/CreateLeague';
import GoalLab from './pages/GoalLab';
import Goals from './pages/Goals';
import Home from './pages/Home';
import Join from './pages/Join';
import League from './pages/League';
import Feed from './pages/Feed';
import InjuredReserve from './pages/InjuredReserve';
import LogGoal from './pages/LogGoal';
import Matchup from './pages/Matchup';
import Me from './pages/Me';
import MyGoals, { EditGoal, PickGoal } from './pages/MyGoals';
import Review from './pages/Review';
import SeasonSetup from './pages/SeasonSetup';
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
      <Route path="/league/:id/season" element={<SeasonSetup />} />
      <Route path="/league/:id/goals" element={<MyGoals />} />
      <Route path="/league/:id/goals/new" element={<PickGoal />} />
      <Route path="/league/:id/goals/new/:templateId" element={<EditGoal />} />
      <Route path="/league/:id/goals/edit/:goalId" element={<EditGoal />} />
      <Route path="/league/:id/review" element={<Review />} />
      <Route path="/league/:id/log/:goalId" element={<LogGoal />} />
      <Route path="/league/:id/week/:w" element={<Matchup />} />
      <Route path="/league/:id/week/:w/:user" element={<Matchup />} />
      <Route path="/league/:id/feed" element={<Feed />} />
      <Route path="/league/:id/ir" element={<InjuredReserve />} />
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
