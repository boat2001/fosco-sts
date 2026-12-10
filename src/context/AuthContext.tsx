import { browserStorage } from '../utils/browserCompatibility';
/**
 * STS Management System
 * Authentication & State Context
 */

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { User, StudentStats, SystemNotification } from '../types';
import { isSessionUser } from '../utils/sessionValidation';

export type LoginErrorCode =
  | 'VALIDATION'
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_NOT_CONFIRMED'
  | 'PROFILE_MISSING'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE'
  | 'OFFLINE'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'IN_PROGRESS'
  | 'CANCELLED'
  | 'UNKNOWN';

export type LoginResult = { success: boolean; error?: string; code?: LoginErrorCode; user?: User };

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  activeView: 'APP' | 'ADMIN_PORTAL' | 'COORDINATOR_PORTAL' | 'LOGIN';
  setActiveView: (view: 'APP' | 'ADMIN_PORTAL' | 'COORDINATOR_PORTAL' | 'LOGIN') => void;
  login: (identifier: string, pass: string) => Promise<LoginResult>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  notifications: SystemNotification[];
  markNotificationRead: (notificationId: string) => Promise<boolean>;
  studentStats: StudentStats | null;
  fetchStudentStats: () => Promise<void>;
  viewMode: 'DESKTOP' | 'MOBILE_SIMULATOR';
  toggleViewMode: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const savedUser = browserStorage.getItem('sts_saved_user');
      // A cached profile is only meaningful alongside a stored session.
      if (!savedUser || !browserStorage.getItem('sts_user_id') || !browserStorage.getItem('sts_token')) {
        browserStorage.removeItem('sts_saved_user');
        return null;
      }
      const parsed = JSON.parse(savedUser);
      return isSessionUser(parsed) ? parsed : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState<string | null>(() => browserStorage.getItem('sts_token'));
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    try {
      return Boolean(browserStorage.getItem('sts_user_id') && browserStorage.getItem('sts_token'));
    } catch {
      return false;
    }
  });
  const [activeView, setActiveView] = useState<'APP' | 'ADMIN_PORTAL' | 'COORDINATOR_PORTAL' | 'LOGIN'>(() => {
    const savedView = browserStorage.getItem('sts_active_view');
    return savedView === 'APP' || savedView === 'ADMIN_PORTAL' || savedView === 'COORDINATOR_PORTAL' || savedView === 'LOGIN'
      ? savedView
      : 'LOGIN';
  });
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);
  const [studentStats, setStudentStats] = useState<StudentStats | null>(null);
  const [viewMode, setViewMode] = useState<'DESKTOP' | 'MOBILE_SIMULATOR'>('DESKTOP');
  const loginInFlight = useRef(false);
  const sessionGeneration = useRef(0);
  const profileRequests = useRef(new Map<string, Promise<void>>());
  const notificationRequests = useRef(new Map<string, Promise<void>>());
  const statsRequests = useRef(new Map<string, Promise<void>>());
  const lastResumeRefresh = useRef(0);

  // Load initial session or demo account
  useEffect(() => {
    browserStorage.setItem('sts_active_view', activeView);
  }, [activeView]);

  useEffect(() => {
    const savedUserId = browserStorage.getItem('sts_user_id');
    const savedToken = browserStorage.getItem('sts_token');

    if (savedUserId && savedToken) {
      void fetchUser(savedUserId, savedToken, true);
    } else {
      // Default initial view: LOGIN
      setIsLoading(false);
    }
  }, []);

  /* Periodic profile refresh removed: sessions remain stable until explicit refresh/logout.
  useEffect(() => {
    if (!user?.id || !token) return;

    const isPendingApproval = user.role === 'STUDENT' && user.status === 'PENDING APPROVAL';
    const intervalMs = isPendingApproval ? 15000 : user.role === 'STUDENT' ? 30000 : 60000;

    const pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') void fetchUser(user.id, token);
    }, intervalMs);

    return () => clearInterval(pollTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role, user?.status, token]);

  // */

  /* Resume refresh removed: refresh the page only when the user explicitly chooses it.
  useEffect(() => {
    if (!user?.id || !token) return;

    const refreshProfile = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastResumeRefresh.current < 1500) return;
      lastResumeRefresh.current = Date.now();
      void fetchUser(user.id, token);
    };

    document.addEventListener('visibilitychange', refreshProfile);
    window.addEventListener('focus', refreshProfile);

    return () => {
      document.removeEventListener('visibilitychange', refreshProfile);
      window.removeEventListener('focus', refreshProfile);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, token]);
  */

  const fetchUser = async (userId: string, authToken: string, includeRelatedData = false) => {
    const requestKey = `${userId}:${authToken.slice(-12)}`;
    const pendingRequest = profileRequests.current.get(requestKey);
    if (pendingRequest) return pendingRequest;

    const generation = sessionGeneration.current;
    const request = (async () => {
      try {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 7000);
        let res: Response;
        let data: any;
        try {
          res = await fetch(`/api/auth/me/${encodeURIComponent(userId)}`, { headers: { Authorization: `Bearer ${authToken}` }, signal: controller.signal });
          if (res.ok) data = await res.json();
        } finally {
          window.clearTimeout(timeoutId);
        }
        if (generation !== sessionGeneration.current) return;
        if (res.ok) {
          if (!isSessionUser(data?.user) || data.user.id !== userId) throw new Error('Invalid session profile response');
          setUser(data.user);
          browserStorage.setItem('sts_saved_user', JSON.stringify(data.user));
          setToken(authToken);
          const savedView = browserStorage.getItem('sts_active_view');
          if (data.user.role === 'ADMIN') {
            setActiveView(savedView === 'APP' ? 'APP' : 'ADMIN_PORTAL');
          } else if (data.user.role === 'STS_COORDINATOR') {
            setActiveView(savedView === 'APP' ? 'APP' : 'COORDINATOR_PORTAL');
          } else {
            setActiveView('APP');
          }
          if (includeRelatedData) {
            void fetchNotifications(data.user.id, authToken);
            if (data.user.role === 'STUDENT') void fetchStatsForStudent(data.user.id, authToken);
          }
        } else if (res.status === 401 || res.status === 403) {
          browserStorage.removeItem('sts_user_id');
          browserStorage.removeItem('sts_token');
          browserStorage.removeItem('sts_saved_user');
          setUser(null);
          setToken(null);
          setNotifications([]);
          setStudentStats(null);
          setActiveView('LOGIN');
        }
      } catch (err) {
        console.error('Error fetching current user:', err);
        // Keep the restored account and active view available on poor or offline connections.
      } finally {
        if (generation === sessionGeneration.current) setIsLoading(false);
      }
    })();
    profileRequests.current.set(requestKey, request);
    try {
      await request;
    } finally {
      if (profileRequests.current.get(requestKey) === request) profileRequests.current.delete(requestKey);
    }
  };

  const login = async (identifier: string, pass: string): Promise<LoginResult> => {
    if (loginInFlight.current) return { success: false, code: 'IN_PROGRESS', error: 'Sign-in is already in progress.' };
    loginInFlight.current = true;
    const loginGeneration = ++sessionGeneration.current;

    const attempt = async (): Promise<{ res: Response; data: any }> => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: identifier.trim(), password: pass }),
          signal: controller.signal
        });
        const data = await res.json().catch(() => null);
        if (res.ok && (!isSessionUser(data?.user) || typeof data?.token !== 'string' || !data.token)) {
          throw new Error('Invalid sign-in response');
        }
        return { res, data: data || {} };
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    try {
      let result: { res: Response; data: any } | null = null;
      let lastError: unknown = null;

      // One quiet retry for cold starts and brief network drops. Never for a
      // definite answer such as wrong credentials, suspension or rate limiting.
      for (let tryNumber = 0; tryNumber < 2; tryNumber++) {
        if (tryNumber > 0) await new Promise(resolve => window.setTimeout(resolve, 900));
        if (loginGeneration !== sessionGeneration.current) return { success: false, code: 'CANCELLED', error: 'Sign-in was cancelled.' };
        try {
          result = await attempt();
          lastError = null;
          if (![502, 503, 504].includes(result.res.status)) break;
        } catch (err) {
          result = null;
          lastError = err;
          if (!navigator.onLine) break;
        }
      }

      if (loginGeneration !== sessionGeneration.current) return { success: false, code: 'CANCELLED', error: 'Sign-in was cancelled.' };

      if (!result) {
        if (!navigator.onLine) {
          return { success: false, code: 'OFFLINE', error: 'You appear to be offline. Reconnect to the internet and try again.' };
        }
        if ((lastError as any)?.name === 'AbortError') {
          return { success: false, code: 'TIMEOUT', error: 'The server is taking too long to respond. Please try again.' };
        }
        return { success: false, code: 'NETWORK', error: 'We could not reach the server. Check your internet connection and try again.' };
      }

      const { res, data } = result;
      if (!res.ok) {
        const code: LoginErrorCode = data.code
          || (res.status === 401 ? 'INVALID_CREDENTIALS'
            : res.status === 429 ? 'RATE_LIMITED'
            : res.status >= 500 ? 'SERVICE_UNAVAILABLE'
            : 'UNKNOWN');
        const fallback = code === 'INVALID_CREDENTIALS'
          ? 'Incorrect index number/email or password.'
          : code === 'RATE_LIMITED'
          ? 'Too many sign-in attempts. Please wait a few minutes and try again.'
          : code === 'SERVICE_UNAVAILABLE'
          ? 'The sign-in service is temporarily unavailable. Please try again in a moment.'
          : 'Sign-in failed. Please try again.';
        return { success: false, code, error: data.error || fallback };
      }

      setUser(data.user);
      setToken(data.token);
      browserStorage.setItem('sts_saved_user', JSON.stringify(data.user));
      setNotifications([]);
      setStudentStats(null);
      browserStorage.setItem('sts_user_id', data.user.id);
      browserStorage.setItem('sts_token', data.token);

      if (data.user.role === 'ADMIN') {
        setActiveView('ADMIN_PORTAL');
      } else if (data.user.role === 'STS_COORDINATOR') {
        setActiveView('COORDINATOR_PORTAL');
      } else {
        setActiveView('APP');
        if (data.user.role === 'STUDENT') fetchStatsForStudent(data.user.id, data.token);
      }

      fetchNotifications(data.user.id, data.token);
      setIsLoading(false);
      return { success: true, user: data.user };
    } finally {
      loginInFlight.current = false;
    }
  };

  const logout = () => {
    sessionGeneration.current++;
    setUser(null);
    setToken(null);
    setNotifications([]);
    setStudentStats(null);
    browserStorage.removeItem('sts_user_id');
    browserStorage.removeItem('sts_token');
    browserStorage.removeItem('sts_active_view');
    browserStorage.removeItem('sts_saved_user');
    browserStorage.removeItem('sts-admin-active-tab');
    browserStorage.removeItem('sts-coordinator-active-tab');
    setActiveView('LOGIN');
  };

  const refreshUser = async () => {
    if (user?.id && token) {
      await fetchUser(user.id, token);
    }
  };

  const fetchNotifications = async (userId: string, authToken = token) => {
    const requestKey = `${userId}:${authToken?.slice(-12) || ''}`;
    const pending = notificationRequests.current.get(requestKey);
    if (pending) return pending;
    const generation = sessionGeneration.current;
    const request = (async () => {
      try {
        const res = await fetch(`/api/notifications/${encodeURIComponent(userId)}`, { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} });
        if (res.ok && generation === sessionGeneration.current) {
          const data = await res.json();
          if (generation === sessionGeneration.current) setNotifications(data.notifications || []);
        }
      } catch (err) {
        if (generation === sessionGeneration.current) console.error('Failed to fetch notifications:', err);
      }
    })();
    notificationRequests.current.set(requestKey, request);
    try {
      await request;
    } finally {
      if (notificationRequests.current.get(requestKey) === request) notificationRequests.current.delete(requestKey);
    }
  };

  const markNotificationRead = async (notificationId: string) => {
    if (!user || !token) return false;
    try {
      const response = await fetch(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!response.ok) return false;
      setNotifications(current => current.map(notification => notification.id === notificationId ? { ...notification, isRead: true } : notification));
      return true;
    } catch {
      return false;
    }
  };

  const fetchStatsForStudent = async (studentUserId: string, authToken = token) => {
    const requestKey = `${studentUserId}:${authToken?.slice(-12) || ''}`;
    const pending = statsRequests.current.get(requestKey);
    if (pending) return pending;
    const generation = sessionGeneration.current;
    const request = (async () => {
      try {
        const res = await fetch(`/api/attendance/stats/${encodeURIComponent(studentUserId)}`, { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} });
        if (res.ok && generation === sessionGeneration.current) {
          const data = await res.json();
          if (generation === sessionGeneration.current) setStudentStats(data.stats);
        }
      } catch (err) {
        if (generation === sessionGeneration.current) console.error('Failed to fetch student stats:', err);
      }
    })();
    statsRequests.current.set(requestKey, request);
    try {
      await request;
    } finally {
      if (statsRequests.current.get(requestKey) === request) statsRequests.current.delete(requestKey);
    }
  };

  const fetchStudentStats = async () => {
    if (user?.id && user.role === 'STUDENT') {
      await fetchStatsForStudent(user.id);
    }
  };

  /* Periodic notification refresh removed.
  useEffect(() => {
    if (!user?.id) return;

    const refreshTimer = setInterval(() => {
      if (document.visibilityState === 'visible') void fetchNotifications(user.id);
    }, 15000);

    return () => clearInterval(refreshTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role, token]);
  */

  const toggleViewMode = () => {
    setViewMode(prev => (prev === 'DESKTOP' ? 'MOBILE_SIMULATOR' : 'DESKTOP'));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        activeView,
        setActiveView,
        login,
        logout,
        refreshUser,
        notifications,
        markNotificationRead,
        studentStats,
        fetchStudentStats,
        viewMode,
        toggleViewMode
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
