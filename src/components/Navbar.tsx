
import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { UserAvatar } from './common/UserAvatar';
import {
  ShieldCheck,
  User as UserIcon,
  LogOut,
  Bell,
  ChevronDown,
  WifiOff,
  LifeBuoy,
  Globe,
  ExternalLink,
  CircleHelp,
  Phone,
  Mail,
  Menu,
  X
} from 'lucide-react';
import type { UserRole } from '../types';
import { FOSCO_WEBSITE_URL, STS_COORDINATOR_EMAIL, STS_COORDINATOR_PHONE } from '../config/contact';

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Administrator',
  STS_COORDINATOR: 'STS Coordinator',
  STUDENT: 'Student',
  STAFF: 'Staff',
  LECTURER: 'Lecturer',
  SUPERVISOR: 'Supervisor',
  ASSESSMENT_OFFICER: 'Assessment Officer'
};

const formatStatus = (status: string) =>
  status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' ');

const formatNotificationTime = (value: string | number | Date) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) return time;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  return date.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

type NavbarProps = {
  navigationOpen: boolean;
  onToggleNavigation: () => void;
};

export const Navbar: React.FC<NavbarProps> = ({ navigationOpen, onToggleNavigation }) => {
  const { user: authUser, logout, activeView, setActiveView, notifications, markNotificationRead } = useAuth();
  // The sign-in screen is always a signed-out view, even if a stale profile is still cached.
  const user = activeView === 'LOGIN' ? null : authUser;
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() => typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [showNetworkInfo, setShowNetworkInfo] = useState(false);
  const [infoPanel, setInfoPanel] = useState<'help' | 'more' | 'account-help' | null>(null);
  const [scrolledAway, setScrolledAway] = useState(false);

  // Below lg the header slides away while scrolling down and returns on any scroll up.
  useEffect(() => {
    let lastY = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        const delta = y - lastY;
        if (Math.abs(delta) < 6) return;
        setScrolledAway(delta > 0 && y > 96);
        lastY = y;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!showNotifications && !showUserMenu && !showNetworkInfo && !infoPanel) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setShowNotifications(false);
      setShowUserMenu(false);
      setShowNetworkInfo(false);
      setInfoPanel(null);
    };
    // Close any open popover when the user presses outside it. A document listener is used
    // because the header is transformed (hide-on-scroll), which confines fixed backdrops to it.
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const owner = target?.closest<HTMLElement>('[data-popover]')?.dataset.popover;
      if (owner !== 'network') setShowNetworkInfo(false);
      if (owner !== 'notifications') setShowNotifications(false);
      if (owner !== 'account') setShowUserMenu(false);
      setInfoPanel(current => {
        if (current === 'account-help') return owner === 'account' ? current : null;
        return owner === 'info' ? current : null;
      });
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [showNotifications, showUserMenu, showNetworkInfo, infoPanel]);

  const anyPopoverOpen = showNotifications || showUserMenu || showNetworkInfo || infoPanel !== null || navigationOpen;
  const headerHidden = scrolledAway && !anyPopoverOpen;
  const unreadCount = notifications.filter(n => !n.isRead).length;
  const roleLabel = user ? ROLE_LABELS[user.role] ?? formatStatus(user.role) : '';
  const markAllRead = () => {
    notifications.filter(n => !n.isRead).forEach(n => { void markNotificationRead(n.id); });
  };

  const helpDialog = (
    <div role="dialog" aria-label="Need help?" className="absolute right-0 z-50 mt-2 w-[min(18rem,calc(100vw-1rem))] rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-xl">
      <p className="text-base font-bold">Need help?</p>
      <p className="mt-1 text-sm text-slate-600">Contact the STS Coordinator.</p>
      <div className={`mt-3 grid gap-2 ${STS_COORDINATOR_EMAIL ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <a href={`tel:${STS_COORDINATOR_PHONE}`} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800">
          <Phone className="h-4 w-4" aria-hidden="true" /> Call
        </a>
        {STS_COORDINATOR_EMAIL && (
          <a href={`mailto:${STS_COORDINATOR_EMAIL}`} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-emerald-600 bg-white text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
            <Mail className="h-4 w-4" aria-hidden="true" /> Email
          </a>
        )}
      </div>
    </div>
  );

  return (
    <header
      className={`sticky top-0 z-40 border-b border-slate-200 bg-white shadow-xs transition-transform duration-200 lg:translate-y-0 ${
        headerHidden ? '-translate-y-full' : 'translate-y-0'
      }`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:max-w-none lg:px-5">
        <div className="flex h-16 items-center justify-between gap-2 sm:h-20 sm:gap-4">
          {/* Left: Navigation, branding & STS Logo */}
          <div className="flex min-w-0 items-center gap-1 sm:gap-3">
            {(activeView === 'ADMIN_PORTAL' || activeView === 'COORDINATOR_PORTAL' || (activeView === 'APP' && user && ['ASSESSMENT_OFFICER', 'LECTURER', 'STAFF', 'SUPERVISOR'].includes(user.role))) && (
              <button
                type="button"
                onClick={onToggleNavigation}
                aria-label={navigationOpen ? 'Close navigation' : 'Open navigation'}
                aria-expanded={navigationOpen}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50 sm:h-11 sm:w-11 sm:rounded-xl lg:hidden"
              >
                {navigationOpen ? <X className="h-5 w-5 sm:h-6 sm:w-6" /> : <Menu className="h-5 w-5 sm:h-6 sm:w-6" />}
              </button>
            )}
            <div className="flex min-w-0 items-center gap-3 cursor-pointer" onClick={() => user && setActiveView(user.role === 'ADMIN' ? 'ADMIN_PORTAL' : user.role === 'STS_COORDINATOR' ? 'COORDINATOR_PORTAL' : 'APP')}>
            <img
              src="/logo.png"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = '/logo.png';
              }}
              alt="Foso College of Education crest"
              className="h-11 w-auto max-w-[48px] shrink-0 object-contain drop-shadow-xs sm:h-14 sm:max-w-[60px]"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-base font-extrabold leading-tight tracking-tight text-emerald-950 sm:text-2xl">
                  STS Management System
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] leading-tight text-slate-500 font-medium sm:text-sm">
                Supported Teaching in Schools – FOSCO
              </p>
            </div>
          </div>
          </div>

          {/* Right Controls */}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-3">
            {user && (user.role === 'ADMIN' || user.role === 'STS_COORDINATOR') && (
              <div className="hidden items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 md:flex">
                <button
                  type="button"
                  onClick={() => setActiveView(user.role === 'ADMIN' ? 'ADMIN_PORTAL' : 'COORDINATOR_PORTAL')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[10px] font-bold transition sm:px-3 sm:text-xs ${
                    activeView === 'ADMIN_PORTAL' || activeView === 'COORDINATOR_PORTAL'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title={user.role === 'ADMIN' ? 'Admin Dashboard' : 'Coordinator Dashboard'}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span className="whitespace-nowrap">{user.role === 'ADMIN' ? 'Admin Dashboard' : 'Coordinator Dashboard'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('APP')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[10px] font-bold transition sm:px-3 sm:text-xs ${
                    activeView === 'APP'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Student View"
                >
                  <UserIcon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Student</span>
                </button>
              </div>
            )}
            {/* Connectivity: only surfaced when the device is offline */}
            {!isOnline && (
              <div className="relative" data-popover="network">
                <button
                  type="button"
                  onClick={() => setShowNetworkInfo(!showNetworkInfo)}
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-2.5 text-xs font-bold text-amber-900 hover:bg-amber-100 sm:h-11 sm:px-3"
                  aria-label="You are offline. Show details"
                >
                  <WifiOff className="h-4 w-4 text-amber-700" />
                  <span className="hidden sm:inline">Offline</span>
                </button>
                {showNetworkInfo && (
                  <>
                    <div className="absolute right-0 z-50 mt-2 w-72 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-xl">
                      <p className="text-sm font-bold">You're offline</p>
                      <p className="mt-1 text-xs leading-5 text-slate-600">
                        Check-ins made now are saved on this device and sync automatically when your connection returns.
                      </p>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Help & college links: inline on large screens. Below that they fold into a
                Help menu when signed out, or into the account menu when signed in. */}
            <div className="relative" data-popover="info">
              <div className="hidden items-center gap-2 lg:flex">
                <button
                  type="button"
                  onClick={() => setInfoPanel(infoPanel === 'help' ? null : 'help')}
                  aria-expanded={infoPanel === 'help'}
                  aria-haspopup="dialog"
                  className="inline-flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                >
                  <LifeBuoy className="h-5 w-5 text-emerald-700" />
                  Need help?
                </button>
                <a
                  href={FOSCO_WEBSITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  <Globe className="h-5 w-5 text-emerald-700" />
                  FOSCO website
                  <ExternalLink className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </div>

              {!user && (
              <button
                type="button"
                onClick={() => setInfoPanel(infoPanel ? null : 'more')}
                aria-label="Help and links"
                aria-expanded={infoPanel !== null}
                aria-haspopup="menu"
                className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 sm:h-11 sm:px-3 lg:hidden"
              >
                <CircleHelp className="h-5 w-5 text-emerald-700" />
                <span className="hidden sm:inline">Help</span>
                <ChevronDown className={`hidden h-4 w-4 text-slate-400 transition-transform sm:block ${infoPanel ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              )}

              {(infoPanel === 'help' || infoPanel === 'more') && (
                <>
                  {infoPanel === 'more' ? (
                    <div role="menu" className="absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 text-slate-900 shadow-xl">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => setInfoPanel('help')}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <LifeBuoy className="h-5 w-5 text-emerald-700" />
                        Need help?
                      </button>
                      <a
                        role="menuitem"
                        href={FOSCO_WEBSITE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setInfoPanel(null)}
                        className="flex w-full items-center gap-3 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Globe className="h-5 w-5 text-emerald-700" />
                        <span className="flex-1">FOSCO website</span>
                        <ExternalLink className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      </a>
                    </div>
                  ) : helpDialog}
                </>
              )}
            </div>

            {user ? (
              <>

                {/* Notifications Icon & Popover */}
                <div className="relative" data-popover="notifications">
                  <button
                    onClick={() => setShowNotifications(!showNotifications)}
                    className="relative flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-all hover:bg-slate-100 hover:text-slate-700 sm:h-11 sm:w-11"
                    title="Notifications"
                    aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
                  >
                    <Bell className="h-5 w-5 sm:h-6 sm:w-6" />
                    {unreadCount > 0 && (
                      <span className="absolute right-0.5 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </span>
                    )}
                  </button>

                  {showNotifications && (
                    <>
                      <div
                        role="dialog"
                        aria-label="Notifications"
                        className="fixed inset-x-4 top-20 z-50 mx-auto max-h-[80vh] max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-xl animate-in fade-in slide-in-from-top-2 duration-200 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 sm:max-w-none"
                      >
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                          <h4 className="font-bold text-sm text-slate-800 flex items-center gap-1.5">
                            <Bell className="w-4 h-4 text-emerald-600" />
                            Notifications
                          </h4>
                          {unreadCount > 0 ? (
                            <button
                              type="button"
                              onClick={markAllRead}
                              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
                            >
                              Mark all as read
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500 font-medium">All caught up</span>
                          )}
                        </div>
                        <div className="max-h-64 overflow-y-auto space-y-2 mt-2 pr-1">
                          {notifications.length === 0 ? (
                            <div className="text-center py-6 text-slate-400 text-xs">
                              You have no notifications yet.
                            </div>
                          ) : (
                            notifications.map((n) => (
                              <button
                                type="button"
                                key={n.id}
                                onClick={() => { void markNotificationRead(n.id); }}
                                aria-label={`${n.isRead ? 'Open' : 'Mark as read'} notification: ${n.title}`}
                                className={`w-full p-2.5 rounded-xl border text-left transition-colors ${n.isRead ? 'bg-slate-50 border-slate-100 hover:bg-emerald-50/50' : 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100'}`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <h5 className="font-bold text-xs text-emerald-900 break-words leading-snug">{n.title}</h5>
                                  <span className="text-[10px] text-slate-400 font-mono shrink-0">
                                    {formatNotificationTime(n.createdAt)}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-600 mt-1 leading-snug break-words whitespace-normal">{n.message}</p>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Account menu */}
                <div className="relative" data-popover="account">
                  <button
                    type="button"
                    onClick={() => setShowUserMenu(!showUserMenu)}
                    aria-haspopup="menu"
                    aria-expanded={showUserMenu}
                    className="flex h-10 items-center gap-1 rounded-xl border border-slate-200 p-1 transition-all hover:bg-slate-100 sm:h-12 sm:gap-2.5 sm:px-2"
                  >
                    <UserAvatar
                      src={user.profilePhotoUrl}
                      name={`${user.firstName} ${user.lastName}`}
                      size="sm"
                    />
                    <div className="hidden max-w-[11rem] sm:block text-left">
                      <div className="truncate text-sm font-bold text-slate-800">
                        {user.firstName} {user.lastName}
                      </div>
                      <div className="truncate text-xs font-medium text-slate-500">
                        {roleLabel}
                        {user.status && user.status !== 'APPROVED' && (
                          <span className="ml-1 font-semibold text-amber-700">· {formatStatus(user.status)}</span>
                        )}
                      </div>
                    </div>
                    <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${showUserMenu ? 'rotate-180' : ''}`} />
                  </button>

                  {showUserMenu && (
                    <>
                      <div role="menu" className="absolute right-0 z-50 mt-2 w-72 overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl">
                        <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-4">
                          <UserAvatar src={user.profilePhotoUrl} name={`${user.firstName} ${user.lastName}`} size="md" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900">{user.firstName} {user.lastName}</p>
                            <p className="truncate text-xs text-slate-500">{user.email || roleLabel}</p>
                          </div>
                        </div>

                        {(user.role === 'ADMIN' || user.role === 'STS_COORDINATOR') && (
                          <div className="border-b border-slate-100 py-1 md:hidden">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setShowUserMenu(false);
                                setActiveView(activeView === 'APP' ? (user.role === 'ADMIN' ? 'ADMIN_PORTAL' : 'COORDINATOR_PORTAL') : 'APP');
                              }}
                              className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                            >
                              {activeView === 'APP'
                                ? <ShieldCheck className="h-4 w-4 text-slate-400" />
                                : <UserIcon className="h-4 w-4 text-slate-400" />}
                              {activeView === 'APP'
                                ? (user.role === 'ADMIN' ? 'Switch to admin dashboard' : 'Switch to coordinator dashboard')
                                : 'Switch to student view'}
                            </button>
                          </div>
                        )}
                        <div className="py-1 lg:hidden">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setShowUserMenu(false);
                              setInfoPanel('account-help');
                            }}
                            className="flex lg:hidden w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <LifeBuoy className="h-4 w-4 text-slate-400" />
                            Need help?
                          </button>
                          <a
                            role="menuitem"
                            href={FOSCO_WEBSITE_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setShowUserMenu(false)}
                            className="flex lg:hidden w-full items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Globe className="h-4 w-4 text-slate-400" />
                            <span className="flex-1">FOSCO website</span>
                            <ExternalLink className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                            <span className="sr-only">(opens in a new tab)</span>
                          </a>
                        </div>
                        <div className="border-t border-slate-100 py-1 lg:border-t-0">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setShowUserMenu(false);
                              logout();
                            }}
                            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50"
                          >
                            <LogOut className="h-4 w-4" />
                            Sign out
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {infoPanel === 'account-help' && (
                    <>
                      {helpDialog}
                    </>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
};
