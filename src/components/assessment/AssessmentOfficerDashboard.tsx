import React, { useState } from 'react';
import { FileText, LogOut, MessageSquare, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { FinalScores } from '../admin/FinalScores';
import { PortalSidebar, PortalNavSection } from '../admin/PortalSidebar';

type OfficerView = 'SCORES' | 'FEEDBACK';

const OFFICER_NAV: PortalNavSection<OfficerView>[] = [
  {
    items: [
      { id: 'SCORES', label: 'Score lists', icon: FileText },
      { id: 'FEEDBACK', label: 'Report / feedback', icon: MessageSquare }
    ]
  }
];

type AssessmentOfficerDashboardProps = {
  navOpen: boolean;
  onCloseNavigation: () => void;
};

export const AssessmentOfficerDashboard: React.FC<AssessmentOfficerDashboardProps> = ({ navOpen, onCloseNavigation }) => {
  const { user, token, logout } = useAuth();
  const [activeView, setActiveView] = useState<OfficerView>('SCORES');
  const [feedback, setFeedback] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  if (!user) return null;
  const sendFeedback = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!feedback.trim() || !token) return;
    setSending(true); setMessage('');
    try {
      const response = await fetch('/api/assessment-officer/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ message: feedback }) });
      const data = await response.json();
      setMessage(response.ok ? data.message : data.error || 'Unable to send feedback.');
      if (response.ok) setFeedback('');
    } catch { setMessage('Network error. Please try again.'); }
    finally { setSending(false); }
  };
  return <section className="min-h-screen bg-slate-50 lg:flex">
    <PortalSidebar<OfficerView>
      title="Assessment Officer"
      sections={OFFICER_NAV}
      activeTab={activeView}
      onSelect={setActiveView}
      mobileOpen={navOpen}
      onCloseMobile={onCloseNavigation}
    />
    <div className="min-w-0 flex-1 px-4 py-8 sm:px-6 lg:px-8">
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col justify-between gap-4 rounded-2xl bg-emerald-950 p-6 text-white shadow-lg sm:flex-row sm:items-center"><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-300">Assessment Platform</p><h1 className="mt-1 text-2xl font-black">Welcome, {user.firstName}</h1><p className="mt-1 text-sm text-emerald-100">Review administrator-sent final-score lists and report issues.</p></div><button onClick={logout} className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-xs font-bold"><LogOut className="h-4 w-4" /> Logout</button></header>
      <nav className="flex gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm lg:hidden"><button type="button" onClick={() => setActiveView('SCORES')} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold ${activeView === 'SCORES' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}><FileText className="h-4 w-4" /> Score lists</button><button type="button" onClick={() => setActiveView('FEEDBACK')} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold ${activeView === 'FEEDBACK' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}><MessageSquare className="h-4 w-4" /> Report / feedback</button></nav>
      {activeView === 'SCORES' ? <FinalScores /> : <form onSubmit={sendFeedback} className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="flex items-center gap-2 text-lg font-black text-slate-900"><MessageSquare className="h-5 w-5 text-emerald-600" /> Send report or feedback</h2><p className="mt-1 text-sm text-slate-500">Send a note directly to the administrator.</p><textarea required value={feedback} onChange={event => setFeedback(event.target.value)} rows={7} placeholder="Describe a missing list, score issue, or processing note..." className="mt-5 w-full rounded-xl border border-slate-300 p-3 text-sm" />{message && <p className="mt-3 text-xs font-bold text-slate-600">{message}</p>}<button type="submit" disabled={sending} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60">{sending ? 'Sending...' : 'Send feedback'}<Send className="h-4 w-4" /></button></form>}
    </div>
    </div>
  </section>;
};
