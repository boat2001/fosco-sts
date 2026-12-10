/**
 * STS Management System
 * Student Pending Reassignment Gatekeeper Screen
 *
 * Shown to APPROVED students who have completed a semester and are now
 * awaiting the admin to approve & assign them to a different school for the
 * next semester. Auto-polls the user so the screen auto-dismisses the moment
 * the admin completes the reassignment.
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { OutProgrammeStudentFlow } from './OutProgrammeStudentFlow';
import { UserAvatar } from '../common/UserAvatar';
import { motion } from 'motion/react';
import {
  RefreshCw,
  LogOut,
  ShieldAlert,
  Sparkles,
School,
  GraduationCap,
  ArrowRight
} from 'lucide-react';

export const PendingReassignmentScreen: React.FC = () => {
  const { user, token, logout, refreshUser } = useAuth();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState('');
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [outProgrammeActive, setOutProgrammeActive] = useState(false);

  useEffect(() => {
    if (user?.level !== 300) return;
    let active = true;
    const checkOutProgramme = async () => {
      try {
        const response = await fetch('/api/out-programme/availability', {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const data = response.ok ? await response.json() : null;
        if (active) setOutProgrammeActive(Boolean(data?.active));
      } catch {
        if (active) setOutProgrammeActive(false);
      }
    };
    void checkOutProgramme();
    const timer = window.setInterval(() => { void checkOutProgramme(); }, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, [token, user?.level]);

  // Auto-poll approval/reassignment status every 5s. The AuthContext also
  // polls the user, so once the admin approves & assigns a new school the
  // router immediately switches back to the student dashboard.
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
      setRefreshMessage('Checked server status. Still awaiting administrator approval & reassignment.');
      setLastCheckedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 800);
  };

  const nextSemester = user?.semester || 'First';
  const nextLevel = user?.level || 100;
  const previousLevel = user?.previousLevel;
  const wasPromoted = Boolean(previousLevel && user?.level && user.level > previousLevel);

  if (outProgrammeActive) return <OutProgrammeStudentFlow fullScreen />;

  return (
    <div className="min-h-[90vh] flex flex-col items-center justify-center p-4 sm:p-6 bg-slate-50">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="max-w-xl w-full bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden text-center"
      >
        {/* Animated Banner */}
        <div className="bg-gradient-to-r from-amber-700 via-amber-600 to-yellow-500 p-8 text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full blur-2xl pointer-events-none" />

          {/* Pending Pulse Rings */}
          <div className="relative mb-6 inline-block">
            <motion.div
              animate={{ scale: [1, 1.25, 1], opacity: [0.6, 0.2, 0.6] }}
              transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut', type: 'tween' }}
              className="absolute -inset-3 rounded-full bg-yellow-300/40 blur-md"
            />
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-white to-amber-200 text-amber-800 flex items-center justify-center shadow-xl relative z-10">
              <School className="w-10 h-10 text-amber-800 animate-pulse" />
            </div>
          </div>

          <h2 className="text-2xl sm:text-3xl font-black tracking-tight mb-2">
            {wasPromoted ? 'Congratulations! 🎉' : 'Semester Completed!'}
          </h2>
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white text-amber-800 font-bold text-xs shadow-md">
            <Sparkles className="w-3.5 h-3.5" />
            Status: PENDING REASSIGNMENT
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 sm:p-8 space-y-6">
          <p className="text-sm sm:text-base text-slate-700 leading-relaxed font-medium">
            {wasPromoted
              ? `You have successfully completed Level ${previousLevel} and have been promoted to Level ${nextLevel}. You have not yet been assigned to a school for your new level. Please wait for the Admin to assign your new school.`
              : `You have completed your current semester at Level ${nextLevel}. Please wait for the Admin to assign your school placement before attendance resumes.`}
          </p>

          {/* Student Identification Card */}
          {user && (
            <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 text-left flex items-center gap-4">
              <UserAvatar
                src={user.profilePhotoUrl}
                name={`${user.firstName} ${user.lastName}`}
                size="lg"
                className="rounded-xl border-2 border-amber-500 shadow-xs"
              />
              <div className="flex-1 min-w-0">
                <h4 className="font-bold text-sm text-amber-950 truncate">
                  {user.firstName} {user.middleName} {user.lastName}
                </h4>
                <div className="text-xs text-amber-800 font-mono font-medium">
                  Student ID: {user.studentId || 'Generating...'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {user.programmeName || 'Academic Programme'} • {user.indexNumber}
                </div>
              </div>
            </div>
          )}

          {/* Next Semester Summary */}
          <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 text-left">
            <div className="flex items-center gap-2 mb-2">
              <GraduationCap className="w-5 h-5 text-emerald-700" />
              <span className="text-xs font-black text-emerald-900 uppercase tracking-wider">
                Upcoming Semester
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-700 text-white font-black text-xs">
                  Level {nextLevel}
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500 text-emerald-950 font-black text-xs">
                  {nextSemester} Semester
                </span>
              </div>
              <ArrowRight className="w-5 h-5 text-emerald-700" />
              <span className="text-xs font-bold text-slate-500">New School Pending</span>
            </div>
            {user?.previousAssignedSchoolName && (
              <p className="mt-3 border-t border-emerald-200 pt-3 text-xs text-slate-600">
                Previous school: <span className="font-bold text-slate-800">{user.previousAssignedSchoolName}</span>
              </p>
            )}
          </div>

          {refreshMessage && (
            <p className="text-xs text-amber-700 bg-amber-50 p-3 rounded-xl border border-amber-200 font-medium">
              {refreshMessage}
            </p>
          )}

          {lastCheckedAt && (
            <p className="text-[11px] text-slate-400 font-mono font-medium flex items-center justify-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              Auto-checking reassignment status every 5s — Last check: {lastCheckedAt}
            </p>
          )}

          {/* Notice */}
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-left">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <p className="text-xs font-semibold text-amber-900 leading-relaxed">
              Attendance is paused until your new school is assigned. The administrator will notify you
              once your placement is approved.
            </p>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4 border-t border-slate-100">
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="w-full sm:w-auto px-6 py-2.5 text-xs font-bold text-emerald-950 bg-yellow-400 rounded-xl hover:bg-yellow-300 shadow-md flex items-center justify-center gap-2 transition-all"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              Refresh Status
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
          Note: Admin notification sent to Ministry of Education / STS Operations Team.
        </div>
      </motion.div>
    </div>
  );
};
