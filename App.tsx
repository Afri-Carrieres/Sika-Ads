
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Analytics } from "@vercel/analytics/next"
import { SpeedInsights } from "@vercel/speed-insights/next"
import { AccountType, UserRole, Notification, Proof, Campaign } from './types';
import { supabase } from './supabase';
import Layout from './components/Layout';
import Header from './components/Header';
import { InstallPrompt } from './components/InstallPrompt';
import PushNotificationBanner from './components/PushNotificationBanner';
import ToastContainer from './components/ToastContainer';
import { ToastMessage } from './components/Toast';
import AmbassadorDashboard from './views/diffuser/AmbassadorDashboard';
import CampaignMarketplace from './views/diffuser/CampaignMarketplace';
import CampaignShareOption from './views/diffuser/CampaignShareOption';
import TaskHistory from './views/diffuser/TaskHistory';
import ReferralNetwork from './views/diffuser/ReferralNetwork';
import StrategyNotes from './views/diffuser/StrategyNotes';
import AdminPanel from './views/admin/AdminPanel';
import AdminCreateCampaign from './views/admin/AdminCreateCampaign';
import LandingPage from './views/public/LandingPage';
import CreateCampaign from './views/campaigns/CreateCampaign';
import PaymentPage from './views/campaigns/PaymentPage';
import SuccessCampaign from './views/campaigns/SuccessCampaign';
import LoginView from './views/auth/LoginView';
import AdminLoginView from './views/auth/AdminLoginView';
import RegistrationForm from './views/auth/RegistrationForm';
import WalletView from './views/account/WalletView';
import VerificationPending from './views/auth/VerificationPending';
import ProfilePage from './views/account/ProfilePage';
import ResetPasswordView from './views/auth/ResetPasswordView';
import AccountTypeSelection from './views/auth/AccountTypeSelection';
import LegacyAccountTypeSelection from './views/auth/LegacyAccountTypeSelection';
import AboutView from './views/public/AboutView';
import LegalView from './views/public/LegalView';
import TermsView from './views/public/TermsView';
import ContactView from './views/public/ContactView';
import PrivacyView from './views/public/PrivacyView';
import NotFoundView from './views/public/NotFoundView';
import MyCampaigns from './views/campaigns/MyCampaigns';
import OrganizationDashboard from './views/organization/OrganizationDashboard';
import OrganizationBriefs from './views/organization/OrganizationBriefs';
import OrganizationBriefDetail from './views/organization/OrganizationBriefDetail';
import OrganizationAssets from './views/organization/OrganizationAssets';
import OrganizationInvitationAccept from './views/organization/OrganizationInvitationAccept';
import CreatorDashboard from './views/creator/CreatorDashboard';
import CreatorBriefs from './views/creator/CreatorBriefs';
import CreatorAssignments from './views/creator/CreatorAssignments';
import CreatorAssignmentDetail from './views/creator/CreatorAssignmentDetail';
import ScrollToTop from './components/ScrollToTop';
import "./styles/index.css";
import { useAuthRedirect } from './hooks/useAuthRedirect';

import { useUserData } from './hooks/useUserData';
import { deleteAllCampaigns } from './services/resetCampaigns';
import { initializeDatabase } from './services/initDb';
import { cleanupNonAdminUsers } from './services/cleanupUsers';
import { validateCampaignPayment } from './services/gomboPlus';
import { sendAdminCampaignCreatedPush } from './services/onesignalService';
import { Clock, Loader2 } from 'lucide-react';

type AppView = 'landing' | 'app' | 'about' | 'legal' | 'terms' | 'contact' | 'privacy' | 'advertise' | 'advertise-success' | 'login' | 'admin-login' | 'register-choice' | 'register' | 'verification-pending' | 'reset-password' | 'organization-invitation' | 'not-found';

// Helper to parse current path and return view + tab
const parsePathname = (pathname: string): { view: AppView; tab: string } => {
  const pathWithoutLeadingSlash = pathname.replace(/^\//, '');
  
  if (!pathWithoutLeadingSlash || pathWithoutLeadingSlash === '') {
    return { view: 'landing', tab: 'dashboard' };
  }

  const parts = pathWithoutLeadingSlash.split('/').filter(Boolean);
  const firstPart: string = parts[0] || '';

  if (firstPart === 'app') {
    return { view: 'app', tab: parts.slice(1).join('/') || 'dashboard' };
  }

  if (firstPart === 'profile' && parts.length === 1) {
    return { view: 'app', tab: 'profile' };
  }
  if (firstPart === 'organization-invitation' && parts.length === 1) {
    return { view: 'organization-invitation', tab: 'dashboard' };
  }

  if (firstPart === 'admin' && parts[1] === 'login' && parts.length === 2) {
    return { view: 'admin-login', tab: 'dashboard' };
  }
  if (firstPart === 'register' && parts.length === 1) {
    return { view: 'register-choice', tab: 'dashboard' };
  }
  if (firstPart === 'register' && parts.length === 2
      && ['diffuser', 'creator', 'organization'].includes(parts[1])) {
    return { view: 'register', tab: 'dashboard' };
  }

  const publicViews: AppView[] = ['about', 'legal', 'terms', 'contact', 'privacy', 'advertise', 'advertise-success', 'login', 'admin-login', 'verification-pending', 'reset-password'];
  if (parts.length === 1 && publicViews.includes(firstPart as AppView)) {
    return { view: firstPart as AppView, tab: 'dashboard' };
  }

  return { view: 'not-found', tab: 'dashboard' };
};

const App: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  
  const [view, setViewInternal] = useState<AppView>(parsePathname(location.pathname).view);
  const [currentTab, setCurrentTabInternal] = useState<string>(parsePathname(location.pathname).tab);

  const [proofs, setProofs] = useState<(Proof & { campaignTitle: string; userName: string })[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pendingCampaignId, setPendingCampaignId] = useState<string | null>(null);
  const [pendingCampaignTitle, setPendingCampaignTitle] = useState<string>('');
  const [pendingAmount, setPendingAmount] = useState<number>(0);
  const [showPayment, setShowPayment] = useState(false);
  const [successData, setSuccessData] = useState({ campaignId: '', amount: 0 });
  const [redirectAfterLogin, setRedirectAfterLogin] = useState<typeof view | null>(null);
  const accountProvisioningRef = useRef<string | null>(null);
  const accountProvisioningInFlightRef = useRef<string | null>(null);
  const [accountSetupError, setAccountSetupError] = useState('');
  const [pendingOrgInvitationToken, setPendingOrgInvitationToken] = useState(() => {
    try {
      return localStorage.getItem('sikaads_pending_org_invitation') || '';
    } catch {
      return '';
    }
  });

  const { user, userData, loading, isAdmin, isStaff } = useUserData();

  // Sync pathname changes to view/tab state
  useEffect(() => {
    const { view: newView, tab: newTab } = parsePathname(location.pathname);
    setViewInternal(newView);
    setCurrentTabInternal(newTab);
    // Retient le dernier onglet de l'espace membre pour y revenir après
    // une sortie (profil, landing, login) ou une reconnexion.
    if (newView === 'app' && localStorage.getItem('sikaads_last_tab') !== newTab) {
      localStorage.setItem('sikaads_last_tab', newTab);
    }
    if (newView === 'organization-invitation') {
      const token = new URLSearchParams(location.search).get('token');
      if (token) {
        setPendingOrgInvitationToken(token);
        localStorage.setItem('sikaads_pending_org_invitation', token);
      }
    }
    // Toute navigation de page amène l'utilisateur en haut de la page
    // (les scrolls vers sections locales sont déclenchés après, via setTimeout).
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  // Auth state change handler
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        navigate('/reset-password');
      }
      // Quand l'utilisateur clique sur le lien de vérification dans l'email,
      // Supabase émet USER_UPDATED avec email_confirmed_at renseigné.
      // On redirige alors automatiquement vers le dashboard.
      if ((event === 'USER_UPDATED' || event === 'SIGNED_IN') && session?.user?.email_confirmed_at) {
        // Ne PAS écraser la route si l'utilisateur est déjà dans l'espace membre
        // (ex : retour sur /app/marketplace après restauration de la session).
        const p = window.location.pathname;
        if (p.startsWith('/app') || p.startsWith('/profile')) return;
        const lastTab = localStorage.getItem('sikaads_last_tab') || 'dashboard';
        navigate(`/app/${lastTab}`);
      }
    });
    return () => subscription.unsubscribe();
  }, [navigate]);

  useEffect(() => {
    if (!user || !userData || isStaff) return;

    let pendingType: AccountType | null = null;
    try {
      const saved = localStorage.getItem('sikaads_pending_signup_type');
      if (saved === 'diffuser' || saved === 'creator' || saved === 'organization') {
        pendingType = saved;
      }
    } catch (storageError) {
      console.error('Unable to read the pending account type:', storageError);
    }

    const metadataType = user.user_metadata?.account_type;
    const accountType = userData.account_type
      || (metadataType === 'diffuser' || metadataType === 'creator' || metadataType === 'organization' ? metadataType : null)
      || pendingType;
    if (!accountType) return;

    if (userData.account_type && pendingType && pendingType !== userData.account_type) {
      localStorage.removeItem('sikaads_pending_signup_type');
      pendingType = null;
    }

    const operationKey = `${user.id}:${accountType}`;
    if (
      accountProvisioningRef.current === operationKey
      || accountProvisioningInFlightRef.current === operationKey
    ) return;

    accountProvisioningInFlightRef.current = operationKey;
    const provision = async () => {
      try {
        if (!userData.account_type && pendingType && metadataType !== pendingType) {
          const { error: metadataError } = await supabase.auth.updateUser({
            data: { account_type: pendingType },
          });
          if (metadataError) throw metadataError;
        }

        const { error: provisioningError } = await supabase.rpc('complete_account_registration');
        if (provisioningError) throw provisioningError;

        accountProvisioningRef.current = operationKey;
        setAccountSetupError('');
        if (pendingType) localStorage.removeItem('sikaads_pending_signup_type');
      } catch (provisioningError: any) {
        console.error('Unable to provision the selected account type:', provisioningError);
        setAccountSetupError(provisioningError?.message || 'Impossible de préparer votre espace.');
      } finally {
        if (accountProvisioningInFlightRef.current === operationKey) {
          accountProvisioningInFlightRef.current = null;
        }
      }
    };

    provision();
  }, [user?.id, userData?.id, userData?.account_type, user?.user_metadata?.account_type, isStaff]);

    useEffect(() => {
      // Special handling: tracking redirect URLs like /ref/:ref/:campaignId or /ref?ref=:ref&campaignId=:campaignId
      try {
        const path = window.location.pathname || '';
        if (path === '/ref' || path.startsWith('/ref/')) {
          const urlParamsTrack = new URLSearchParams(window.location.search);
          const platform = urlParamsTrack.get('platform') || null;
          let ref = urlParamsTrack.get('ref') || null;
          let campaignId = urlParamsTrack.get('campaignId') || null;

          if (!ref || !campaignId) {
            const parts = path.split('/').filter(Boolean); // ['ref', 'u123', '<campaignId>']
            ref = ref || parts[1] || null;
            campaignId = campaignId || parts[2] || null;
          }

          if (campaignId) {
            // Non-blocking insert to record click
            (async () => {
              try {
                await supabase.from('campaign_clicks').insert([{ campaign_id: campaignId, referrer: ref, platform, user_agent: navigator.userAgent }]);
              } catch (err) {
                console.warn('Erreur enregistrement click:', err);
              }
            })();
          }

          // Redirect to homepage (spa) after logging
          navigate('/');
          return; // stop further init
        }

      } catch (err) {
        console.warn('Error handling /ref redirect:', err);
      }

      // Handle ?mode=resetPassword (fallback pour les liens sans hash fragment)
      const urlParams = new URLSearchParams(window.location.search);
      const mode = urlParams.get('mode');
      if (mode === 'resetPassword') {
        // Ne pas naviguer ici : onAuthStateChange (PASSWORD_RECOVERY) le fera de façon fiable
        // On laisse Supabase traiter le token dans la query string
        return;
      }
    }, [navigate]);

    // Wrapper for setView to navigate using React Router
    const setView = (v: AppView) => {
      if (v === 'landing') {
        navigate('/');
      } else if (v === 'app') {
        const lastTab = localStorage.getItem('sikaads_last_tab') || 'dashboard';
        navigate(`/app/${lastTab}`);
      } else {
        navigate(`/${v}`);
      }
      // Aussi si la route ne change pas (ex: clic sur « Mentions » depuis /legal).
      window.scrollTo({ top: 0 });
    };

    // Wrapper for setTab to update app path
    const setTab = (t: string) => {
      navigate(`/app/${t}`);
    };

    useEffect(() => {
      if (loading) return;
      // initializeDatabase();
      // deleteAllCampaigns();
      // cleanupNonAdminUsers();

      if (user && !user.email_confirmed_at && view !== 'verification-pending') {
        if (view === 'app' || view === 'advertise') {
          setView('verification-pending');
        }
        return;
      }

      if (user) { // Autoriser même si email_confirmed_at est false pour les tests
        if (['login', 'register', 'register-choice', 'verification-pending'].includes(view)) {
          if (redirectAfterLogin) {
            setView(redirectAfterLogin);
            setRedirectAfterLogin(null);
          } else {
            setView('app');
          }
        }
      }

      if (!user && (view === 'app' || view === 'verification-pending' || view === 'advertise')) {
        if (view === 'advertise') {
          setRedirectAfterLogin('advertise');
        }
        // Si l'utilisateur essaie d'acceder a une route admin, rediriger vers /admin/login
        if (currentTab.startsWith('admin')) {
          setView('admin-login');
        } else {
          setView('landing');
          // On redirige vers login pour forcer l'auth apres avoir clique sur "Je veux faire de la pub"
          if (view === 'advertise') {
            setView('login');
          }
        }
      }

      if (user && userData && view === 'app') {
        if (!isStaff && userData.status !== 'active') {
          setView('verification-pending');
          return;
        }
        // PROTECTION RENFORCEE: Redirection immediate si non-staff essaie d'acceder aux routes admin
        if (!isStaff && currentTab.startsWith('admin')) {
          console.warn('[SECURITY] Non-staff user attempted to access admin route:', currentTab);
          setTab('dashboard');
        }

        // Auto-redirect staff vers dashboard admin
        if (isStaff && currentTab === 'dashboard' && !currentTab.startsWith('admin')) {
          setTab('admin-dashboard');
        }

        if (!isStaff && userData.account_type) {
          const homeTab = userData.account_type === 'creator'
            ? 'creator'
            : userData.account_type === 'organization'
              ? 'organization'
              : 'dashboard';
          const allowedTabs: Record<AccountType, string[]> = {
            diffuser: ['dashboard', 'marketplace', 'tasks', 'notes', 'wallet', 'profile'],
            creator: ['creator', 'creator/briefs', 'creator/assignments', 'profile'],
            organization: ['organization', 'organization/briefs', 'organization/assets', 'create-campaign', 'my-campaigns', 'profile'],
          };
          const allowed = allowedTabs[userData.account_type];
          const exactAllowed = allowed.includes(currentTab);
          const detailAllowed = userData.account_type === 'organization'
            ? currentTab.startsWith('organization/briefs/')
            : userData.account_type === 'creator'
              ? currentTab.startsWith('creator/assignments/')
              : currentTab.startsWith('campaign-share/');
          if (currentTab === 'dashboard' || (!exactAllowed && !detailAllowed)) {
            setTab(homeTab);
          }
        }
      }

      if (user && userData && view === 'advertise' && !isStaff
          && userData.account_type !== 'organization') {
        setTab(userData.account_type === 'creator' ? 'creator' : 'dashboard');
      }

      // PROTECTION: Si user est connecte mais n'est pas staff et essaie d'acceder a /admin/login
      if (user && view === 'admin-login') {
        if (!isStaff) {
          console.warn('[SECURITY] Non-staff user attempted to access admin login');
          setView('landing');
        } else {
          // Deja connecte et staff, rediriger vers le dashboard admin
          setView('app');
          setTab('admin-dashboard');
        }
      }

    }, [user, userData, loading, isStaff, view, currentTab]);


    const handleRoleSwitch = () => {
      if (isStaff) {
        setTab(currentTab.startsWith('admin') ? 'dashboard' : 'admin-dashboard');
      }
    };

    const addNotification = (notif: Omit<Notification, 'id' | 'createdAt' | 'read'>) => {
      // console.log("Notification trigger:", notif);

      // Déterminer le type de toast basé sur le type de notification
      let toastType: 'success' | 'error' | 'warning' | 'info' = 'info';
      if (notif.type === 'status') {
        if (notif.title.includes('✅') || notif.title.includes('validé') || notif.title.includes('envoyée')) {
          toastType = 'success';
        } else if (notif.title.includes('❌') || notif.title.includes('rejet') || notif.title.includes('erreur')) {
          toastType = 'error';
        } else if (notif.title.includes('⏳') || notif.title.includes('révision')) {
          toastType = 'info';
        }
      } else if (notif.type === 'payout') {
        toastType = 'success';
      }

      // Créer le toast
      const toastId = `toast-${Date.now()}-${Math.random()}`;
      const toast: ToastMessage = {
        id: toastId,
        title: notif.title.replace(/[✅❌⏳]/g, '').trim(),
        message: notif.message,
        type: toastType,
        duration: toastType === 'error' ? 7000 : 5000
      };

      // Ajouter le toast
      setToasts(prev => [...prev, toast]);
    };

    const removeToast = (id: string) => {
      setToasts(prev => prev.filter(t => t.id !== id));
    };

    const renderContent = () => {
      // Si Staff et sur un onglet admin -> Panneau Admin
      if (isStaff && currentTab.startsWith('admin')) {
        // Cas spécifique pour la page de création VIP
        if (currentTab === 'admin-create-vip' && isAdmin) {
          return <AdminCreateCampaign onSuccess={() => { setTab('admin-campaigns'); }} onCancel={() => { setTab('admin-dashboard'); }} />;
        }
        return <AdminPanel proofs={proofs} setProofs={setProofs} addNotification={addNotification} activeTab={currentTab} />;
      }

      if (currentTab.startsWith('campaign-share/')) {
        const campaignId = currentTab.split('/')[1] || '';
        return (
          <CampaignShareOption
            campaignId={campaignId}
            onBack={() => setTab('marketplace')}
          />
        );
      }

      if (currentTab.startsWith('organization/briefs/')) {
        const briefId = currentTab.split('/')[2] || '';
        return (
          <OrganizationBriefDetail
            briefId={briefId}
            onNavigate={setTab}
            addNotification={addNotification}
          />
        );
      }

      if (currentTab.startsWith('creator/assignments/')) {
        const assignmentId = currentTab.split('/')[2] || '';
        return (
          <CreatorAssignmentDetail
            assignmentId={assignmentId}
            onNavigate={setTab}
            addNotification={addNotification}
          />
        );
      }

      switch (currentTab) {
        case 'dashboard':
          if (userData?.account_type === 'creator') return <CreatorDashboard onNavigate={setTab} addNotification={addNotification} />;
          if (userData?.account_type === 'organization') return <OrganizationDashboard onNavigate={setTab} addNotification={addNotification} />;
          return <AmbassadorDashboard userData={userData} onNavigateToWallet={() => setTab('wallet')} />;
        case 'marketplace': return <CampaignMarketplace onShareCampaign={(campaignId) => setTab(`campaign-share/${campaignId}`)} />;
        case 'tasks': return <TaskHistory proofs={proofs} setProofs={setProofs} addNotification={addNotification} />;
        // case 'referrals': return <ReferralNetwork />;
        case 'notes': return <StrategyNotes />;
        case 'wallet': return <WalletView onWithdrawalRequested={(a, p) => console.log('Withdrawal requested', a, p)} />;
        case 'create-campaign': return <CreateCampaign onSuccess={handleCampaignFormSuccess} onCancel={() => setTab('dashboard')} />;
        case 'my-campaigns': return <MyCampaigns onRetryPayment={(id, amount, title) => { setPendingCampaignId(id); setPendingAmount(amount); setPendingCampaignTitle(title || ''); setShowPayment(true); }} onNavigateToCreate={() => setTab('create-campaign')} />;
        case 'organization': return <OrganizationDashboard onNavigate={setTab} addNotification={addNotification} />;
        case 'organization/briefs': return <OrganizationBriefs onNavigate={setTab} addNotification={addNotification} />;
        case 'organization/assets': return <OrganizationAssets onNavigate={setTab} addNotification={addNotification} />;
        case 'creator': return <CreatorDashboard onNavigate={setTab} addNotification={addNotification} />;
        case 'creator/briefs': return <CreatorBriefs onNavigate={setTab} />;
        case 'creator/assignments': return <CreatorAssignments onNavigate={setTab} addNotification={addNotification} />;
        case 'profile': return <ProfilePage />;
        default:
          if (userData?.account_type === 'creator') return <CreatorDashboard onNavigate={setTab} addNotification={addNotification} />;
          if (userData?.account_type === 'organization') return <OrganizationDashboard onNavigate={setTab} addNotification={addNotification} />;
          return <AmbassadorDashboard userData={userData} onNavigateToWallet={() => setTab('wallet')} />;
      }
    };

    const handleGoToLogin = async () => {
      await supabase.auth.signOut();
      setView('login');
    };

    const handleResendVerification = async () => {
      if (!user?.email) throw new Error('Email introuvable.');
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: user.email,
        options: { emailRedirectTo: `${window.location.origin}/app` }
      });
      if (error) throw error;
    };

    // if (loading) {
    //   return (
    //     <div className="min-h-screen flex items-center justify-center bg-gray-50">
    //       <Loader2 className="animate-spin text-indigo-600" size={32} />
    //     </div>
    //   );
    // }

    // if (loadingUser) {
    //   return (
    //     <div className="flex items-center justify-center h-96">
    //       <Clock className="animate-spin text-indigo-600" size={40} />
    //     </div>
    //   );
    // }


    // ⚠️ Ne PAS retourner tôt ici : ça démonterait tous les composants enfants
    // et ferait perdre les données des formulaires en cours de saisie.
    // À la place, on affiche un overlay par-dessus le contenu existant.
    const showLoadingOverlay = loading && view !== 'landing' && view !== 'reset-password' && view !== 'not-found';

    if (view === 'register-choice') {
      return (
        <AccountTypeSelection
          onSelect={(type) => navigate(`/register/${type}${location.search}`)}
          onLogin={() => setView('login')}
          onBack={() => setView('landing')}
        />
      );
    }

    if (view === 'login') return <LoginView onSuccess={() => setView(redirectAfterLogin || 'app')} onGoBack={() => setView('landing')} onGoToRegister={() => setView('register')} />
    if (view === 'admin-login') return <AdminLoginView onSuccess={() => { setView('app'); setTab('admin-dashboard'); }} onGoBack={() => setView('landing')} />
    if (view === 'register') return <RegistrationForm
      accountType={location.pathname.split('/')[2] as AccountType}
      onComplete={(dest) => {
      if (dest === 'verification') { setView('verification-pending'); return; }
      // Nouveau compte : atterrir sur le dashboard, pas sur le dernier onglet d'une session précédente
      localStorage.setItem('sikaads_last_tab', 'dashboard');
      setView(redirectAfterLogin || 'app');
    }}
      onCancel={() => navigate('/register')}
      onGoToLogin={() => setView('login')}
    />;
    if (view === 'verification-pending') return <VerificationPending email={user?.email} ageVerification={userData?.status !== 'active'} onGoToLogin={handleGoToLogin} onResend={handleResendVerification} />;
    if (view === 'reset-password') return <ResetPasswordView onSuccess={() => setView('login')} onBackToLogin={() => setView('login')} />;
    const invitationToken = pendingOrgInvitationToken
      || (view === 'organization-invitation' ? new URLSearchParams(location.search).get('token') || '' : '');
    if (invitationToken && (view === 'organization-invitation' || Boolean(user))) {
      return (
        <OrganizationInvitationAccept
          token={invitationToken}
          userEmail={user?.email}
          accountType={userData?.account_type}
          onLogin={() => {
            setPendingOrgInvitationToken(invitationToken);
            localStorage.setItem('sikaads_pending_org_invitation', invitationToken);
            setView('login');
          }}
          onRegister={() => {
            setPendingOrgInvitationToken(invitationToken);
            localStorage.setItem('sikaads_pending_org_invitation', invitationToken);
            navigate('/register/organization');
          }}
          onDismiss={() => {
            localStorage.removeItem('sikaads_pending_org_invitation');
            setPendingOrgInvitationToken('');
            window.location.assign(user ? '/app/dashboard' : '/');
          }}
          onAccepted={(organizationId) => {
            localStorage.removeItem('sikaads_pending_org_invitation');
            localStorage.setItem('sikaads_active_org_id', organizationId);
            localStorage.setItem('sikaads_last_tab', 'organization');
            window.location.assign('/app/organization');
          }}
        />
      );
    }
    if (user && userData && !isStaff && view === 'app' && userData.account_type == null) {
      return <LegacyAccountTypeSelection onSelected={() => window.location.assign('/app/dashboard')} />;
    }
    if (accountSetupError && user && view === 'app') {
      return (
        <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
          <section className="max-w-xl rounded-3xl border border-red-200 bg-white p-8 shadow-sm">
            <h1 className="text-xl font-bold text-slate-900">Impossible de préparer votre espace</h1>
            <p role="alert" className="mt-3 text-sm text-red-700">{accountSetupError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 rounded-xl bg-teal-700 px-5 py-3 font-semibold text-white"
            >
              Réessayer
            </button>
          </section>
        </main>
      );
    }
    // Handler appelé après validation du formulaire campagne (avant paiement)
    const handleCampaignFormSuccess = async (campaignDraft: Omit<Campaign, 'id'>, amount: number) => {
      try {
        // Vérifier que l'utilisateur est connecté
        if (!user) {
          // console.error("❌ User not authenticated");
          alert("Erreur: Vous devez être connecté pour créer une campagne.");
          return;
        }

        if (!isStaff && userData?.account_type !== 'organization') {
          alert('La création de campagnes est réservée aux comptes Organisation.');
          setTab(userData?.account_type === 'creator' ? 'creator' : 'dashboard');
          return;
        }

        // console.log("📝 Campaign Draft:", campaignDraft);
        // console.log("💰 Amount:", amount);
        // console.log("👤 User ID:", user.id);

        // Vérifier les champs requis
        const requiredFields = ['title', 'description', 'platform'];
        const missingFields = requiredFields.filter(field => !campaignDraft[field as keyof typeof campaignDraft]);

        if (missingFields.length > 0) {
          // console.error("❌ Missing fields:", missingFields);
          alert(`Erreur: Champs manquants: ${missingFields.join(', ')}`);
          return;
        }

        if (!amount || amount <= 0) {
          // console.error("❌ Invalid amount:", amount);
          alert("Erreur: Le montant doit être supérieur à 0.");
          return;
        }

        const campaignData = {
          ...campaignDraft,
          advertiserId: user.id,        // ✅ Requis par les règles
          advertiserEmail: user.email,    // ✅ Pour contact
          advertiserName: userData?.name || user.user_metadata?.full_name || 'Advertiser',  // ✅ NOUVEAU
          advertiserPhone: userData?.momoNumber || '',  // ✅ NOUVEAU (depuis profil user)
          createdBy: 'user',              // ✅ Doit être 'user'
          paymentStatus: 'pending_payment',
          paymentConfirmed: false,
          campaignPaymentStatus: 'pending_payment',
          paymentAmount: amount,
          paymentMethod: 'gomboplus',
          status: 'pending',              // ✅ Requis par les règles
          priority: false,                 // ✅ Ne pas oublier (ou ça échoue)
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        // console.log("📦 Campaign Data to save:", campaignData);
        const { data, error } = await supabase.from('campaigns').insert(campaignData).select('id').single();
        if (error) throw error;
        if (!data) throw new Error("Erreur lors de la création de la campagne sur Supabase.");

        // console.log("✅ Campaign created with ID:", data.id);
        void sendAdminCampaignCreatedPush(
          campaignDraft.title,
          campaignData.advertiserName,
        );

        setPendingCampaignId(data.id);
        setPendingAmount(amount);
        setPendingCampaignTitle(campaignDraft.title || '');

        // Send email notification for campaign creation
        try {
          await supabase.functions.invoke('send-email', {
            body: {
              to: user.email,
              type: 'campaign_created',
              data: {
                advertiserName: campaignData.advertiserName,
                campaignTitle: campaignDraft.title,
                budget: amount,
                amount: amount,
                campaignId: data.id,
              }
            }
          });
          // console.log("Email de création de campagne envoyé ✅");
        } catch (emailErr) {
          console.warn("Échec envoi email création campagne:", emailErr);
        }

        setShowPayment(true);
      } catch (error: unknown) {
        // console.error("❌ Campaign creation error:", error);

        let errorMessage = "Erreur inconnue";
        if (error instanceof Error) {
          errorMessage = error.message;
        }

        alert(`Erreur lors de la préparation du paiement:\n${errorMessage}`);
      }
    };

    // Handler appelé après paiement réussi
    const handlePaymentSuccess = async (payment: { reference: string; operator: string; recipientNumber: string }) => {
      if (!pendingCampaignId) return;
      try {
        // Activation côté serveur uniquement : le client ne peut pas activer sa campagne.
        // validate-campaign-payment vérifie le statut réel de la transaction Gombo
        // et met à jour paymentConfirmed/status via le service role.
        await validateCampaignPayment({
          campaignId: pendingCampaignId,
          transactionReference: payment.reference,
        });

        setSuccessData({ campaignId: pendingCampaignId, amount: pendingAmount });

        // Send email notification for payment success
        if (user?.email) {
          try {
            await supabase.functions.invoke('send-email', {
              body: {
                to: user.email,
                type: 'campaign_confirmed',
                data: {
                  advertiserName: userData?.name || user.user_metadata?.full_name || 'Annonceur',
                  campaignTitle: successData.campaignId || 'Votre campagne',
                  amount: pendingAmount,
                  campaignId: pendingCampaignId,
                }
              }
            });
            // console.log("Email de confirmation de paiement envoyé ✅");
          } catch (emailErr) {
            console.warn("Échec envoi email confirmation paiement:", emailErr);
          }
        }
      } catch (error) {
        console.error(error);
        alert("Erreur lors de l'enregistrement de la campagne après paiement.");
        return;
      }
      setShowPayment(false);
      setPendingCampaignId(null);
      setPendingCampaignTitle('');
      setPendingAmount(0);
      if (user) {
        setView('app');
        setTab('my-campaigns');
      } else {
        setView('advertise-success');
      }
    };

    // Handler annulation paiement
    const handlePaymentCancel = async () => {
      if (user?.email && pendingCampaignId) {
        try {
          await supabase.functions.invoke('send-email', {
            body: {
              to: user.email,
              type: 'payment_failed',
              data: {
                advertiserName: userData?.name || user.user_metadata?.full_name || 'Annonceur',
                campaignTitle: 'Campagne non payée',
                error: 'Paiement annulé par l\'utilisateur',
              }
            }
          });
        } catch (emailErr) {
          console.warn("Échec envoi email annulation paiement:", emailErr);
        }
      }
      setShowPayment(false);
      setPendingCampaignId(null);
      setPendingCampaignTitle('');
      setPendingAmount(0);
      if (user) {
        setView('app');
        setTab('my-campaigns');
      } else {
        setView('landing');
      }
    };

    if (showPayment && pendingCampaignId) {
      return (
        <PaymentPage
          amount={pendingAmount}
          campaignId={pendingCampaignId}
          campaignTitle={pendingCampaignTitle || 'Votre campagne'}
          onPaymentSuccess={handlePaymentSuccess}
          onCancel={handlePaymentCancel}
        />
      );
    }

    if (view === 'advertise') return <CreateCampaign onSuccess={handleCampaignFormSuccess} onCancel={() => setView('landing')} />;
    if (view === 'advertise-success') return <SuccessCampaign {...successData} onFinish={() => setView('landing')} />;

    return (
      <div className="min-h-screen bg-gray-50 relative">
        <ToastContainer toasts={toasts} onRemoveToast={removeToast} />
        {/* Header uniquement pour les utilisateurs non connectes (landing page) */}
        {/* {!user && (
          <Header
            view={view === 'app' || view === 'profile' ? 'app' : 'landing'}
            role={userData?.role || UserRole.AMBASSADOR}
            setView={(v) => setView(v as any)}
            setRole={() => { }}
            user={user}
          />
        )} */}
        {view === 'landing' ? (
          <LandingPage
            user={user}
            onStart={() => user ? setView('app') : setView('register')}
            onAdvertise={() => setView('advertise')}
            setView={(v) => setView(v as any)}
          />
        ) : view === 'about' ? (
          <AboutView
            onNavigate={(v) => setView(v as any)}
            onStart={() => user ? setView('app') : setView('register')}
          />
        ) : view === 'legal' ? (
          <LegalView
            onNavigate={(v) => setView(v as any)}
            onStart={() => user ? setView('app') : setView('register')}
          />
        ) : view === 'terms' ? (
          <TermsView
            onNavigate={(v) => setView(v as any)}
            onStart={() => user ? setView('app') : setView('register')}
          />
        ) : view === 'contact' ? (
          <ContactView
            onNavigate={(v) => setView(v as any)}
            onStart={() => user ? setView('app') : setView('register')}
          />
        ) : view === 'privacy' ? (
          <PrivacyView
            onNavigate={(v) => setView(v as any)}
            onStart={() => user ? setView('app') : setView('register')}
          />
        ) : view === 'not-found' ? (
          <NotFoundView
            onNavigate={(v) => setView(v)}
            onStart={() => user ? setView('app') : setView('register')}
          />
        ) : (
          <Layout
            role={(currentTab.startsWith('admin') || (isStaff && currentTab === 'profile')) ? (isAdmin ? UserRole.ADMIN : UserRole.MODERATOR) : UserRole.AMBASSADOR}
            currentTab={currentTab}
            setTab={setTab}
            onRoleSwitch={handleRoleSwitch}
          >
            {renderContent()}
          </Layout>
        )}

        {/* ── Cartes flottantes (position: fixed → toujours en bas à droite) ── */}
        <InstallPrompt />
        <PushNotificationBanner userId={user?.id ?? null} userRole={userData?.role} />
        <ScrollToTop />

        {/* ────── Overlay de chargement ──────
          Superposé par-dessus le contenu existant (fixed) pour ne PAS démonter
          les composants enfants et conserver l'état des formulaires en cours. */}
        {showLoadingOverlay && (
          <div
            className="fixed inset-0 z-[9999] flex flex-col items-center justify-center gap-4 text-indigo-600"
            style={{ background: 'rgba(249,250,251,0.85)', backdropFilter: 'blur(4px)' }}
          >
            <div className="w-10 h-10 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
            <p className="font-bold text-sm uppercase tracking-widest">Chargement de votre profil...</p>
          </div>
        )}

      </div>
    );

  };

  export default App;
