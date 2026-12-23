import React from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import LandingPage from '../views/public/LandingPage';
import AboutView from '../views/public/AboutView';
import LegalView from '../views/public/LegalView';
import TermsView from '../views/public/TermsView';
import LoginView from '../views/auth/LoginView';
import RegistrationForm from '../views/auth/RegistrationForm';
import VerificationPending from '../views/auth/VerificationPending';
import ResetPasswordView from '../views/auth/ResetPasswordView';
import ProfilePage from '../views/account/ProfilePage';
import CreateCampaign from '../views/campaigns/CreateCampaign';
import SuccessCampaign from '../views/campaigns/SuccessCampaign';
import Layout from '../components/Layout';
import AmbassadorDashboard from '../views/diffuser/AmbassadorDashboard';
import CampaignMarketplace from '../views/diffuser/CampaignMarketplace';
import TaskHistory from '../views/diffuser/TaskHistory';
import StrategyNotes from '../views/diffuser/StrategyNotes';
import AdminPanel from '../views/admin/AdminPanel';
import AdminCreateCampaign from '../views/admin/AdminCreateCampaign';
import MyCampaigns from '../views/campaigns/MyCampaigns';
import WalletView from '../views/account/WalletView';
import CampaignShareOption from '../views/diffuser/CampaignShareOption';
import PaymentPage from '../views/campaigns/PaymentPage';
import AccountTypeSelection from '../views/auth/AccountTypeSelection';

export type AppRouteParams = {
  view?: string;
  tab?: string;
  campaignId?: string;
};

const RegistrationRoute: React.FC<{
  onComplete: () => void;
  onCancel: () => void;
  onGoToLogin: () => void;
}> = ({ onComplete, onCancel, onGoToLogin }) => {
  const navigate = useNavigate();
  const { accountType: routeType } = useParams<{ accountType: string }>();
  const accountType = (['diffuser', 'creator', 'organization'] as const)
    .find((type) => type === routeType);

  if (!accountType) {
    return (
      <AccountTypeSelection
        onSelect={(type) => navigate(`/register/${type}`)}
        onLogin={onGoToLogin}
        onBack={onCancel}
      />
    );
  }

  return (
    <RegistrationForm
      accountType={accountType}
      onComplete={onComplete}
      onCancel={onCancel}
      onGoToLogin={onGoToLogin}
    />
  );
};

// Helper to create route definitions
export const createRoutes = (
  user: any,
  userData: any,
  isAdmin: boolean,
  isStaff: boolean,
  proofs: any,
  onNavigateFunctions: {
    onStart: () => void;
    onAdvertise: () => void;
    onNavigateToProfile: () => void;
    onNavigateToWallet: () => void;
    onNavigateToCreate: () => void;
    onCampaignFormSuccess: (campaignDraft: any, amount: number) => void;
    onPaymentSuccess: (payment: any) => void;
    onPaymentCancel: () => void;
    onNavigateToTab: (tab: string) => void;
    onGoToLogin: () => void;
    onResendVerification: () => void;
    onRoleSwitch: () => void;
  },
  currentTab: string,
  setProofs: (proofs: any) => void,
  addNotification: (notif: any) => void,
  setTab: (tab: string) => void,
  onBack: () => void
) => {
  return [
    // Public routes
    {
      path: '/',
      element: (
        <LandingPage
          user={user}
          onStart={onNavigateFunctions.onStart}
          onAdvertise={onNavigateFunctions.onAdvertise}
          setView={(v: string) => {
            // Navigate to path instead of using old setView pattern
            window.history.pushState(null, '', `/${v}`);
          }}
        />
      ),
    },
    {
      path: '/about',
      element: (
        <AboutView
          onNavigate={(v: string) => {
            window.history.pushState(null, '', `/${v}`);
          }}
          onStart={onNavigateFunctions.onStart}
        />
      ),
    },
    {
      path: '/legal',
      element: (
        <LegalView
          onNavigate={(v: string) => {
            window.history.pushState(null, '', `/${v}`);
          }}
        />
      ),
    },
    {
      path: '/terms',
      element: (
        <TermsView
          onNavigate={(v: string) => {
            window.history.pushState(null, '', `/${v}`);
          }}
          onStart={onNavigateFunctions.onStart}
        />
      ),
    },
    {
      path: '/login',
      element: (
        <LoginView
          onSuccess={() => {
            window.location.href = '/app';
          }}
          onGoBack={() => {
            window.history.back();
          }}
          onGoToRegister={() => {
            window.history.pushState(null, '', '/register');
          }}
        />
      ),
    },
    {
      path: '/register/:accountType?',
      element: (
        <RegistrationRoute
          onComplete={() => {
            window.history.pushState(null, '', '/verification-pending');
          }}
          onCancel={() => {
            window.history.back();
          }}
          onGoToLogin={() => {
            window.history.pushState(null, '', '/login');
          }}
        />
      ),
    },
    {
      path: '/verification-pending',
      element: (
        <VerificationPending
          email={user?.email}
          onGoToLogin={onNavigateFunctions.onGoToLogin}
          onResend={onNavigateFunctions.onResendVerification}
        />
      ),
    },
    {
      path: '/reset-password',
      element: (
        <ResetPasswordView
          onSuccess={() => {
            window.history.pushState(null, '', '/login');
          }}
          onBackToLogin={() => {
            window.history.pushState(null, '', '/login');
          }}
        />
      ),
    },
    {
      path: '/advertise',
      element: (
        <CreateCampaign
          onSuccess={onNavigateFunctions.onCampaignFormSuccess}
          onCancel={() => {
            window.history.back();
          }}
        />
      ),
    },
    {
      path: '/advertise-success',
      element: (
        <SuccessCampaign
          campaignId=""
          amount={0}
          onFinish={() => {
            window.history.pushState(null, '', '/');
          }}
        />
      ),
    },
    // Protected app routes
    {
      path: '/app',
      element: user ? (
        <Layout
          role={userData?.role || 'ambassador'}
          currentTab={currentTab}
          setTab={setTab}
          onRoleSwitch={onNavigateFunctions.onRoleSwitch}
          onNavigateToProfile={onNavigateFunctions.onNavigateToProfile}
        >
          <AmbassadorDashboard
            userData={userData}
            onNavigateToWallet={onNavigateFunctions.onNavigateToWallet}
          />
        </Layout>
      ) : (
        <Navigate to="/" replace />
      ),
    },
    {
      path: '/profile',
      element: user ? (
        <ProfilePage onBack={onBack} />
      ) : (
        <Navigate to="/" replace />
      ),
    },
    // Catch-all
    {
      path: '*',
      element: <Navigate to="/" replace />,
    },
  ];
};
