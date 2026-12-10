/**
 * STS Management System
 * Student Pending Approval Gatekeeper Screen
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { UserAvatar } from '../common/UserAvatar';
import { motion } from 'motion/react';
import {
  Clock,
  RefreshCw,
  LogOut,
  ShieldAlert,
  CheckCircle2,
  Sparkles,
  School,
  UserCheck
} from 'lucide-react';

export const PendingApprovalScreen: React.FC = () => {
  const { user, logout, refreshUser } = useAuth();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState('');
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  // Auto-poll approval status every 5s. The AuthContext also polls the user,
  // so once the admin approves the account the router immediately switches to
  // the student dashboard — no manual refresh needed.
  useEffect(() => {
    const autoRefresh = setInterval(async () => {
      await refreshUser();
      setLastCheckedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 5000);
    return () => clearInterval(autoRefresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    setRefreshMessage('');
    await refreshUser();
    setTimeout(() => {
      setIsRefreshing(false);
      setRefreshMessage('Checked database status. Still awaiting administrator review.');
      setLastCheckedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 800);
  };

  return (
    <div className="min-h-[90vh] flex flex-col items-center justify-center p-4 sm:p-6 bg-slate-50">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="max-w-xl w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden text-center"
      >
        {/* Animated Banner */}
        <div className="bg-gradient-to-r from-emerald-950 via-emerald-800 to-amber-600 p-8 text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-yellow-400/10 rounded-full blur-2xl pointer-events-none" />

          {/* Pending Pulse Rings */}
          <div className="relative mb-6 inline-block">
            <motion.div
              animate={{ scale: [1, 1.25, 1], opacity: [0.6, 0.2, 0.6] }}
              transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut', type: 'tween' }}
              className="absolute -inset-3 rounded-full bg-yellow-400/40 blur-md"
            />
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-yellow-400 to-amber-300 text-emerald-950 flex items-center justify-center shadow-xl relative z-10">
              <Clock className="w-10 h-10 text-emerald-950 animate-pulse" />
            </div>
          </div>

          <h2 className="text-2xl sm:text-3xl font-black tracking-tight mb-2">
            Registration Submitted
          </h2>
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-yellow-400 text-emerald-950 font-bold text-xs shadow-md">
            <Sparkles className="w-3.5 h-3.5" />
            Status: PENDING APPROVAL
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 sm:p-8 space-y-6">
          <p className="text-sm sm:text-base text-slate-700 leading-relaxed font-medium">
            "Your registration has been successfully submitted and is currently awaiting approval from the administrator. You will gain access to the platform immediately after approval."
          </p>

          {/* Student Identification Card */}
          {user && (
            <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 text-left flex items-center gap-4">
              <UserAvatar
                src={user.profilePhotoUrl}
                name={`${user.firstName} ${user.lastName}`}
                size="lg"
                className="rounded-xl border-2 border-emerald-500 shadow-xs"
              />
              <div className="flex-1 min-w-0">
                <h4 className="font-bold text-sm text-emerald-950 truncate">
                  {user.firstName} {user.middleName} {user.lastName}
                </h4>
                <div className="text-xs text-emerald-700 font-mono font-medium">
                  STS ID: {user.studentId || 'Generating...'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {user.programmeName || 'Academic Programme'} • {user.indexNumber}
                </div>
              </div>
            </div>
          )}

          {refreshMessage && (
            <p className="text-xs text-amber-700 bg-amber-50 p-3 rounded-xl border border-amber-200 font-medium">
              {refreshMessage}
            </p>
          )}

          {lastCheckedAt && (
            <p className="text-[11px] text-slate-400 font-mono font-medium flex items-center justify-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Auto-checking approval status every 5s — Last check: {lastCheckedAt}
            </p>
          )}

          {/* Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4 border-t border-slate-100">
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="w-full sm:w-auto px-6 py-2.5 text-xs font-bold text-emerald-950 bg-yellow-400 rounded-xl hover:bg-yellow-300 shadow-md flex items-center justify-center gap-2 transition-all"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              Refresh Approval Status
            </button>
            <button
              onClick={logout}
              className="w-full sm:w-auto px-6 py-2.5 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-xl border border-rose-200 flex items-center justify-center gap-2 transition-all"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>

        <div className="p-4 bg-slate-100 border-t border-slate-200 text-[11px] text-slate-500 font-medium">
          Note: Notifications are sent to Foso College of Education / STS Operations Team.
        </div>
      </motion.div>
    </div>
  );
};
