import { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigationType } from 'react-router-dom';
import { LanguageProvider } from './contexts/LanguageContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import SplashScreen from './components/SplashScreen';
import Landing from './components/Landing';
import Auth from './components/Auth';
import AuthCallback from './components/AuthCallback';
import Onboarding from './components/Onboarding';
import Home from './components/Home';
import FindCourts from './components/FindCourts';
import CourtDetails from './components/CourtDetails';
import FindGames from './components/FindGames';
import GameDetails from './components/GameDetails';
import Payment from './components/Payment';
import BookingSuccess from './components/BookingSuccess';
import Community from './components/Community';
import Competitions from './components/Competitions';
import Coaching from './components/Coaching';
import ClassesPage from './components/classes/ClassesPage';
import ClassDetailPage from './components/classes/ClassDetailPage';
import ClassPaymentSuccess from './components/classes/ClassPaymentSuccess';
import MyMembershipsPage from './components/memberships/MyMembershipsPage';
import PendingPaymentPage from './components/payments/PendingPaymentPage';
import DayUsePage from './components/dayuse/DayUsePage';
import AdminPage from './components/admin/AdminPage';
import { CLASSES_ENABLED, MEMBERSHIPS_ENABLED } from './lib/features';
import Profile from './components/Profile';
import PublicProfile from './components/PublicProfile';
import GameChat from './components/GameChat';
import CreateGame from './components/CreateGame';
import FixedGroups from './components/FixedGroups';
import RecurringBookingSetup from './components/RecurringBookingSetup';
import RecurringGroupCreation from './components/RecurringGroupCreation';
import RecurringPayment from './components/RecurringPayment';
import MyGroups from './components/MyGroups';
import GroupDetails from './components/GroupDetails';
import SubscriptionGroupSetup from './components/SubscriptionGroupSetup';
import SubscriptionGroupDetails from './components/SubscriptionGroupDetails';
import SubscriptionPlayerJoin from './components/SubscriptionPlayerJoin';
import SubscriptionConfirmation from './components/SubscriptionConfirmation';
import WeeklyConfirmation from './components/WeeklyConfirmation';
import CourtManagerDashboard from './components/CourtManagerDashboard';
import MenuPage from './components/MenuPage';
import Notifications from './components/Notifications';
import PaymentsPage from './components/PaymentsPage';
import SettingsPage from './components/SettingsPage';
import HelpPage from './components/HelpPage';
import TermsPage from './components/TermsPage';
import PrivacyPage from './components/PrivacyPage';
import ResetPassword from './components/ResetPassword';
import BookCourt from './components/BookCourt';
import PrivateGameReview from './components/PrivateGameReview';
import OpenGameReview from './components/OpenGameReview';
import OpenGamePage from './components/OpenGamePage';
import JoinGameReview from './components/JoinGameReview';
import PaymentSuccess from './components/PaymentSuccess';
import MyBookings from './components/MyBookings';
import EditProfile from './components/EditProfile';

/** Root route: already-logged-in visitors skip the marketing Landing and go straight to /home */
/** Tela nova abre no topo (no "voltar" o navegador mantém a posição). */
function ScrollToTop() {
  const { pathname } = useLocation();
  const type = useNavigationType();
  useEffect(() => {
    if (type !== 'POP') window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  return null;
}

function RootRoute() {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex items-center justify-center min-h-screen"><div className="w-8 h-8 border-4 border-violet-600 border-t-transparent rounded-full animate-spin" /></div>;
  if (user) return <Navigate to="/home" replace />;
  return <Landing />;
}

/** Redirect to /auth if not logged in, else render children */
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, profile, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="flex items-center justify-center min-h-screen"><div className="w-8 h-8 border-4 border-violet-600 border-t-transparent rounded-full animate-spin" /></div>;
  if (!user) return <Navigate to="/auth" replace />;
  // Redirect to onboarding if profile is incomplete.
  // Also checks localStorage to avoid a race condition where the profile
  // context hasn't updated yet right after onboarding is saved.
  const onboardingDone = !!localStorage.getItem(`onboarding_done_${user.id}`);
  const profileComplete = !!profile?.onboarding_completed || !!profile?.preferred_position;
  if (profile && !onboardingDone && !profileComplete && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  const location = useLocation();
  // Administração: tela cheia, sessão própria, fora da moldura do app
  if (location.pathname.startsWith('/admin')) return <AdminPage />;
  return (
    <div className="min-h-screen bg-gradient-to-br from-violet-700 via-violet-600 to-indigo-800">
      <div className="max-w-md mx-auto bg-white shadow-2xl min-h-screen">
        <ScrollToTop />
        <Routes>
        {/* Public */}
        <Route path="/" element={<RootRoute />} />
        <Route path="/auth" element={<Auth />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/privacy" element={<PrivacyPage />} />

        {/* Protected */}
        <Route path="/onboarding" element={<ProtectedRoute><Onboarding /></ProtectedRoute>} />
        <Route path="/home" element={<ProtectedRoute><Home /></ProtectedRoute>} />
        <Route path="/find-courts" element={<ProtectedRoute><FindCourts /></ProtectedRoute>} />
        <Route path="/court-details/:id" element={<ProtectedRoute><CourtDetails /></ProtectedRoute>} />
        <Route path="/find-games" element={<ProtectedRoute><FindGames /></ProtectedRoute>} />
        <Route path="/game-details/:id" element={<ProtectedRoute><GameDetails /></ProtectedRoute>} />
        <Route path="/payment" element={<ProtectedRoute><Payment /></ProtectedRoute>} />
        <Route path="/booking-success" element={<ProtectedRoute><BookingSuccess /></ProtectedRoute>} />
        <Route path="/booking-confirmation" element={<ProtectedRoute><Payment /></ProtectedRoute>} />
        <Route path="/create-game" element={<ProtectedRoute><CreateGame /></ProtectedRoute>} />
        <Route path="/create-open-game" element={<ProtectedRoute><CreateGame /></ProtectedRoute>} />
        <Route path="/fixed-groups" element={<ProtectedRoute><FixedGroups /></ProtectedRoute>} />
        <Route path="/recurring-booking-setup" element={<ProtectedRoute><RecurringBookingSetup /></ProtectedRoute>} />
        <Route path="/recurring-group-creation" element={<ProtectedRoute><RecurringGroupCreation /></ProtectedRoute>} />
        <Route path="/recurring-payment" element={<ProtectedRoute><RecurringPayment /></ProtectedRoute>} />
        <Route path="/my-groups" element={<ProtectedRoute><MyGroups /></ProtectedRoute>} />
        <Route path="/group-details/:id" element={<ProtectedRoute><GroupDetails /></ProtectedRoute>} />
        <Route path="/subscription-group-setup" element={<ProtectedRoute><SubscriptionGroupSetup /></ProtectedRoute>} />
        <Route path="/subscription-group-details" element={<ProtectedRoute><SubscriptionGroupDetails /></ProtectedRoute>} />
        <Route path="/subscription-player-join" element={<ProtectedRoute><SubscriptionPlayerJoin /></ProtectedRoute>} />
        <Route path="/subscription-confirmation" element={<ProtectedRoute><SubscriptionConfirmation /></ProtectedRoute>} />
        <Route path="/weekly-confirmation" element={<ProtectedRoute><WeeklyConfirmation /></ProtectedRoute>} />
        <Route path="/court-manager-dashboard" element={<ProtectedRoute><CourtManagerDashboard /></ProtectedRoute>} />
        <Route path="/community" element={<ProtectedRoute><Community /></ProtectedRoute>} />
        <Route path="/competitions" element={<ProtectedRoute><Competitions /></ProtectedRoute>} />
        <Route path="/competition-details/:id" element={<ProtectedRoute><Competitions /></ProtectedRoute>} />
        <Route path="/coaching" element={CLASSES_ENABLED ? <Navigate to="/aulas" replace /> : <ProtectedRoute><Coaching /></ProtectedRoute>} />
        {CLASSES_ENABLED && <Route path="/aulas" element={<ProtectedRoute><ClassesPage /></ProtectedRoute>} />}
        {CLASSES_ENABLED && <Route path="/aulas/pagamento" element={<ProtectedRoute><ClassPaymentSuccess /></ProtectedRoute>} />}
        {CLASSES_ENABLED && <Route path="/aulas/:id" element={<ProtectedRoute><ClassDetailPage /></ProtectedRoute>} />}
        {CLASSES_ENABLED && <Route path="/day-use/:id" element={<ProtectedRoute><DayUsePage /></ProtectedRoute>} />}
        {MEMBERSHIPS_ENABLED && <Route path="/memberships" element={<ProtectedRoute><MyMembershipsPage /></ProtectedRoute>} />}
        <Route path="/pagamento-pendente" element={<ProtectedRoute><PendingPaymentPage /></ProtectedRoute>} />
        <Route path="/pagamento-pendente/:id" element={<ProtectedRoute><PendingPaymentPage /></ProtectedRoute>} />
        <Route path="/coach-details/:id" element={<ProtectedRoute><Coaching /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
        <Route path="/profile/edit" element={<ProtectedRoute><EditProfile /></ProtectedRoute>} />
        <Route path="/player/:id" element={<ProtectedRoute><PublicProfile /></ProtectedRoute>} />
        <Route path="/game-chat/:id" element={<ProtectedRoute><GameChat /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
        <Route path="/menu" element={<ProtectedRoute><MenuPage /></ProtectedRoute>} />
        <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
        <Route path="/payments" element={<ProtectedRoute><PaymentsPage /></ProtectedRoute>} />
        <Route path="/help" element={<ProtectedRoute><HelpPage /></ProtectedRoute>} />
        <Route path="/book-court" element={<ProtectedRoute><BookCourt /></ProtectedRoute>} />
        <Route path="/private-game-review" element={<ProtectedRoute><PrivateGameReview /></ProtectedRoute>} />
        <Route path="/open-game-review" element={<ProtectedRoute><OpenGameReview /></ProtectedRoute>} />
        <Route path="/open-game/:id" element={<ProtectedRoute><OpenGamePage /></ProtectedRoute>} />
        <Route path="/join-game-review/:id" element={<ProtectedRoute><JoinGameReview /></ProtectedRoute>} />
        <Route path="/payment-success" element={<ProtectedRoute><PaymentSuccess /></ProtectedRoute>} />
        <Route path="/my-bookings" element={<ProtectedRoute><MyBookings /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </div>
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);

  return (
    <AuthProvider>
      <LanguageProvider>
        <Router>
          <AppRoutes />
        </Router>
      </LanguageProvider>
      {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}
    </AuthProvider>
  );
}
