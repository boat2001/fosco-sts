
import React, { useState, useEffect } from 'react';
import { browserSessionStorage } from './utils/browserCompatibility';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { LoginScreen } from './components/LoginScreen';
import { SplashLoader } from './components/SplashLoader';
import { ResetPasswordScreen } from './components/ResetPasswordScreen';
import { PendingApprovalScreen } from './components/student/PendingApprovalScreen';
import { PendingReassignmentScreen } from './components/student/PendingReassignmentScreen';
import { ErrorBoundary } from './components/common/ErrorBoundary';

const StudentDashboard = React.lazy(() => import('./components/student/StudentDashboard').then(module => ({ default: module.StudentDashboard })));
const FirstLoginPasswordPrompt = React.lazy(() => import('./components/student/FirstLoginPasswordPrompt').then(module => ({ default: module.FirstLoginPasswordPrompt })));
const AdminPortal = React.lazy(() => import('./components/admin/AdminPortal').then(module => ({ default: module.AdminPortal })));
const SuperAdminPortal = React.lazy(() => import('./components/admin/SuperAdminPortal').then(module => ({ default: module.SuperAdminPortal })));
const StaffDashboard = React.lazy(() => import('./components/staff/StaffDashboard').then(module => ({ default: module.StaffDashboard })));
const AssessmentOfficerDashboard = React.lazy(() => import('./components/assessment/AssessmentOfficerDashboard').then(module => ({ default: module.AssessmentOfficerDashboard })));

type NavigationKey = 'admin' | 'coordinator' | 'assessment' | 'staff';

const AppContent: React.FC = () => {
  // Development only: add ?splash to the URL to keep the loading screen on screen for editing.
  const previewSplash = import.meta.env.DEV && new URLSearchParams(window.location.search).has('splash');
  const { user, activeView, isLoading } = useAuth();
  const [portalNavigation, setPortalNavigation] = useState<Record<NavigationKey, boolean>>(() => ({
    admin: false,
    coordinator: false,
    assessment: false,
    staff: false
  }));

  const activeNavigationKey: NavigationKey | null = activeView === 'ADMIN_PORTAL'
    ? 'admin'
    : activeView === 'COORDINATOR_PORTAL'
      ? 'coordinator'
      : activeView === 'APP' && user?.role === 'ASSESSMENT_OFFICER'
        ? 'assessment'
        : activeView === 'APP' && user && ['LECTURER', 'STAFF', 'SUPERVISOR'].includes(user.role)
          ? 'staff'
          : null;

  const togglePortalNavigation = () => {
    if (!activeNavigationKey) return;
    const key = activeNavigationKey;
    const storageKey = `sts-${key}-nav-open`;
    setPortalNavigation(current => {
      const next = !current[key];
      browserSessionStorage.setItem(storageKey, String(next));
      return { ...current, [key]: next };
    });
  };

  const closePortalNavigation = () => {
    if (!activeNavigationKey) return;
    const key = activeNavigationKey;
    const storageKey = `sts-${key}-nav-open`;
    setPortalNavigation(current => ({ ...current, [key]: false }));
    browserSessionStorage.setItem(storageKey, 'false');
  };

  const navigationOpen = activeNavigationKey ? portalNavigation[activeNavigationKey] : false;

  const isStudentHome = activeView === 'APP' && user?.role === 'STUDENT' && user?.status === 'APPROVED';

 
 
  const renderMainView = () => {
    if (window.location.pathname === '/reset-password') {
      return <ResetPasswordScreen />;
    }

    if (activeView === 'LOGIN') {
      return <LoginScreen />;
    }

    if (activeView === 'ADMIN_PORTAL' && user?.role === 'ADMIN') {
      return <SuperAdminPortal navOpen={navigationOpen} onCloseNavigation={closePortalNavigation} />;
    }

    if (activeView === 'COORDINATOR_PORTAL' && user?.role === 'STS_COORDINATOR') {
      return <AdminPortal navOpen={navigationOpen} onCloseNavigation={closePortalNavigation} />;
    }

    if (activeView === 'APP') {
      if (!user) {
        return <LoginScreen />;
      }
      if (user.mustChangePassword) {
        return <FirstLoginPasswordPrompt />;
      }
      if (user.role === 'STUDENT' && user.status === 'PENDING APPROVAL') {
        return <PendingApprovalScreen />;
      }

      if (user.role === 'STUDENT' && user.status === 'APPROVED' && user.pendingReassignment) {
        return <PendingReassignmentScreen />;
      }

      if (user.role === 'LECTURER' || user.role === 'STAFF' || user.role === 'SUPERVISOR') {
        return <StaffDashboard navOpen={navigationOpen} onCloseNavigation={closePortalNavigation} />;
      }

      if (user.role === 'ASSESSMENT_OFFICER') {
        return <AssessmentOfficerDashboard navOpen={navigationOpen} onCloseNavigation={closePortalNavigation} />;
      }

      return <StudentDashboard />;
    }

    return <LoginScreen />;
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-900 antialiased selection:bg-yellow-300 selection:text-emerald-950">
      <Navbar navigationOpen={navigationOpen} onToggleNavigation={togglePortalNavigation} />
      {(isLoading || previewSplash) && <SplashLoader />}

      <main className="relative flex flex-1 flex-col">
        <ErrorBoundary fallbackTitle="Platform Display Error">
          <React.Suspense
            fallback={null}
          >
            {renderMainView()}
          </React.Suspense>
        </ErrorBoundary>
      </main>

      {/* Global Footer */}
      <footer
        className={`bg-emerald-950 text-emerald-200/80 py-4 px-6 border-t border-emerald-900 text-center text-xs font-medium ${
          isStudentHome ? 'pb-28 sm:pb-16 lg:pb-0' : ''
        }`}
      >
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            © 2026 STS Management System • Official Platform
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-yellow-300/80">
            <img src="/logo.png" alt="" aria-hidden="true" className="h-5 w-5 shrink-0 object-contain" />
            Foso College of Education • Character • Wisdom • Knowledge
          </span>
        </div>
      </footer>
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
