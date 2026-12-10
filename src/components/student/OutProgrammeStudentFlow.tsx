import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import { AlertCircle, BadgeCheck, Check, LockKeyhole, MapPin, PartyPopper, RefreshCw, School, X } from 'lucide-react';

type SchoolChoice = {
  id: string;
  name: string;
  district?: string;
  departmentName: string;
  assignedCount: number;
  capacity: number;
  remaining: number;
  canSelect: boolean;
  reason?: 'LOCKED' | 'FULL' | 'PROGRAMME_NOT_ALLOWED' | 'INVALID_CATEGORY' | 'NOT_CONFIGURED' | null;
};

type Availability = {
  active: boolean;
  placed: boolean;
  canChoose: boolean;
  assignedSchoolId: string | null;
  assignedSchoolName: string | null;
  schools: SchoolChoice[];
};

type OutProgrammeStudentFlowProps = { fullScreen?: boolean };

const unavailableMessage: Record<NonNullable<SchoolChoice['reason']>, string> = {
  LOCKED: 'Locked by administrator',
  FULL: 'At capacity',
  PROGRAMME_NOT_ALLOWED: 'Programme not eligible',
  INVALID_CATEGORY: 'JHS/PRI category unavailable',
  NOT_CONFIGURED: 'Not configured yet'
};

export const OutProgrammeStudentFlow: React.FC<OutProgrammeStudentFlowProps> = ({ fullScreen = false }) => {
  const { token, user, refreshUser } = useAuth();
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectingSchoolId, setSelectingSchoolId] = useState('');
  const [error, setError] = useState('');
  const [congratulations, setCongratulations] = useState('');

  const loadAvailability = async () => {
    try {
      const response = await fetch('/api/out-programme/availability', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load school choices.');
      setAvailability(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load school choices.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAvailability();
    const timer = window.setInterval(() => { void loadAvailability(); }, 15000);
    return () => window.clearInterval(timer);
  }, [token]);

  const selectSchool = async (school: SchoolChoice) => {
    setSelectingSchoolId(school.id);
    setError('');
    try {
      const response = await fetch('/api/out-programme/select-school', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ schoolId: school.id })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to complete placement.');
      setAvailability(current => current ? {
        ...current,
        placed: true,
        canChoose: false,
        assignedSchoolId: school.id,
        assignedSchoolName: school.name
      } : current);
      setCongratulations(school.name);
    } catch (selectionError) {
      setError(selectionError instanceof Error ? selectionError.message : 'Unable to complete placement.');
      await loadAvailability();
    } finally {
      setSelectingSchoolId('');
    }
  };

  const closeCongratulations = async () => {
    setCongratulations('');
    await refreshUser();
  };

  if (loading) return fullScreen ? <div className="grid min-h-[65vh] place-items-center text-sm font-semibold text-slate-500">Checking school availability…</div> : null;
  if (!availability?.active) return null;

  return (
    <>
      <section className={`${fullScreen ? 'mx-auto my-6 max-w-5xl px-4 sm:px-6' : 'mx-4 mt-4 sm:mx-6 lg:mx-auto lg:max-w-7xl'}`}>
        <div className="overflow-hidden border border-emerald-200 bg-white shadow-sm sm:rounded-lg">
          <div className="flex flex-col gap-4 border-b border-emerald-100 bg-emerald-50 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-md bg-emerald-800 text-white"><School className="h-5 w-5" /></span>
              <div>
                <p className="text-[11px] font-black uppercase tracking-widest text-emerald-800">Level 300 · Second Semester</p>
                <h2 className="mt-1 text-xl font-black text-slate-950">Choose your Out Programme school</h2>
                <p className="mt-1 text-sm text-slate-600">Select an available school approved for your programme.</p>
              </div>
            </div>
            <div className="text-xs font-semibold text-slate-600 sm:text-right">
              {user?.programmeName || 'Your registered programme'}
              {user?.indexNumber && <span className="mt-1 block font-mono text-slate-500">{user.indexNumber}</span>}
            </div>
          </div>

          {availability.placed ? (
            <div className="flex flex-col gap-3 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
              <BadgeCheck className="h-6 w-6 shrink-0 text-emerald-700" />
              <div><p className="text-sm font-bold text-slate-900">Welcome to STS Out Programme</p><p className="mt-0.5 text-sm text-slate-600">Your placement is confirmed at {availability.assignedSchoolName || 'your selected school'}.</p></div>
            </div>
          ) : availability.canChoose ? (
            <div className="divide-y divide-slate-200">
              {availability.schools.map(school => (
                <div key={school.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-900">{school.name}</h3>
                    <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><MapPin className="h-3.5 w-3.5" />{school.district || school.departmentName}</p>
                    <p className="mt-1 text-xs text-slate-600">{school.assignedCount} of {school.capacity} places taken · {school.remaining} remaining</p>
                  </div>
                  <button type="button" onClick={() => void selectSchool(school)} disabled={!school.canSelect || Boolean(selectingSchoolId)} className={`inline-flex h-10 min-w-36 items-center justify-center gap-2 rounded-md px-4 text-xs font-bold transition-colors ${school.canSelect ? 'bg-emerald-800 text-white hover:bg-emerald-900' : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-500'}`}>
                    {selectingSchoolId === school.id ? <RefreshCw className="h-4 w-4 animate-spin" /> : school.canSelect ? <Check className="h-4 w-4" /> : <LockKeyhole className="h-4 w-4" />}
                    {selectingSchoolId === school.id ? 'Placing you…' : school.canSelect ? 'Select school' : unavailableMessage[school.reason || 'NOT_CONFIGURED']}
                  </button>
                </div>
              ))}
              {availability.schools.length === 0 && <p className="px-6 py-10 text-center text-sm text-slate-500">No schools are currently available.</p>}
            </div>
          ) : (
            <div className="flex items-start gap-3 px-5 py-5 sm:px-6">
              <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              <div><p className="text-sm font-bold text-slate-900">School already assigned</p><p className="mt-1 text-sm text-slate-600">Your current school is {availability.assignedSchoolName || user?.assignedSchoolName || 'assigned'}. Contact the administrator if it needs to be changed.</p></div>
            </div>
          )}

          {error && <p role="alert" className="flex items-center gap-2 border-t border-rose-200 bg-rose-50 px-5 py-3 text-sm font-semibold text-rose-800"><AlertCircle className="h-4 w-4 shrink-0" />{error}</p>}
        </div>
      </section>

      <AnimatePresence>
        {congratulations && <motion.div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/60 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div role="dialog" aria-modal="true" aria-labelledby="out-programme-congratulations" initial={{ opacity: 0, y: 18, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.98 }} className="relative w-full max-w-md overflow-hidden rounded-lg border border-emerald-200 bg-white text-center shadow-2xl">
            <button type="button" onClick={() => void closeCongratulations()} aria-label="Close congratulations" className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            <div className="bg-emerald-900 px-6 pb-7 pt-9 text-white">
              <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-amber-400 text-emerald-950"><PartyPopper className="h-8 w-8" /></span>
              <p className="mt-4 text-xs font-black uppercase tracking-widest text-emerald-200">Level 300 · Second Semester</p>
              <h2 id="out-programme-congratulations" className="mt-2 text-2xl font-black">Congratulations!</h2>
              <p className="mt-2 text-sm text-emerald-100">Your school placement is confirmed.</p>
            </div>
            <div className="space-y-4 px-6 py-6">
              <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-left"><p className="text-[11px] font-bold uppercase text-slate-500">Your selected school</p><p className="mt-1 break-words text-base font-bold text-slate-900">{congratulations}</p></div>
              <p className="text-sm font-semibold text-emerald-800">Welcome to STS Out Programme</p>
              <button type="button" onClick={() => void closeCongratulations()} className="inline-flex h-11 w-full items-center justify-center rounded-md bg-emerald-800 px-4 text-sm font-bold text-white hover:bg-emerald-900">Continue to my profile</button>
            </div>
          </motion.div>
        </motion.div>}
      </AnimatePresence>
    </>
  );
};