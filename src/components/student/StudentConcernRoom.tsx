import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, MessageSquare, RefreshCw, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AttendanceOverrideRequest } from '../../types';

interface StudentConcernRoomProps {
  onClose: () => void;
}

export const StudentConcernRoom: React.FC<StudentConcernRoomProps> = ({ onClose }) => {
  const { user, token } = useAuth();
  const [concerns, setConcerns] = useState<AttendanceOverrideRequest[]>([]);
  const [issue, setIssue] = useState('');
  const [description, setDescription] = useState('');
  const [networkIssue, setNetworkIssue] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [sendingReplyId, setSendingReplyId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const requestInFlight = useRef(false);
  const loadAbortController = useRef<AbortController | null>(null);

  const loadConcerns = async (silent = false) => {
    if (!token || requestInFlight.current) return;
    requestInFlight.current = true;
    if (!silent) setIsLoading(true);
    const controller = new AbortController();
    loadAbortController.current = controller;
    try {
      const response = await fetch(`/api/student/concerns?limit=50&offset=${page * 50}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to load your concerns.');
      setConcerns(Array.isArray(data.requests) ? data.requests : []);
      setHasMore(Boolean(data.hasMore));
      setErrorMessage('');
    } catch (error) {
      if (!controller.signal.aborted && !silent) setErrorMessage(error instanceof Error ? error.message : 'Unable to load your concerns.');
    } finally {
      requestInFlight.current = false;
      if (loadAbortController.current === controller) loadAbortController.current = null;
      if (!controller.signal.aborted) setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadConcerns();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadConcerns(true);
    }, 15000);
    return () => {
      window.clearInterval(timer);
      loadAbortController.current?.abort();
    };
  }, [token, user?.id, page]);

  const submitConcern = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token || isSubmitting || !issue || !description.trim()) return;
    setIsSubmitting(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const response = await fetch('/api/attendance/override-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ issue, problemDescription: description.trim(), networkIssue })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to submit your concern.');
      setSuccessMessage(data.message || 'Your concern has been submitted.');
      setIssue('');
      setDescription('');
      setNetworkIssue(false);
      if (page !== 0) setPage(0);
      else await loadConcerns(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to submit your concern. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const sendFollowUp = async (requestId: string) => {
    const message = replyDrafts[requestId]?.trim();
    if (!token || !message || sendingReplyId) return;
    setSendingReplyId(requestId);
    setErrorMessage('');
    try {
      const response = await fetch(`/api/student/concerns/${encodeURIComponent(requestId)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not send your follow-up.');
      setReplyDrafts(current => ({ ...current, [requestId]: '' }));
      await loadConcerns(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Could not send your follow-up.');
    } finally {
      setSendingReplyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-4 sm:px-6">
          <button type="button" onClick={onClose} aria-label="Back to check-in" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase text-emerald-700">Student support</p>
            <h1 className="text-lg font-black text-slate-900">Concern Room</h1>
          </div>
          <button type="button" onClick={() => void loadConcerns()} disabled={isLoading} aria-label="Refresh concerns" className="ml-auto rounded-lg p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <section className="h-fit border-b border-slate-200 pb-6 lg:border-b-0 lg:border-r lg:pr-8 lg:pb-0">
          <h2 className="text-base font-black text-slate-900">Submit a concern</h2>
          <p className="mt-1 text-xs text-slate-500">Your message goes to the STS administrators and stays linked to your account.</p>
          {user?.assignedSchoolName && <p className="mt-3 text-xs font-semibold text-slate-700">{user.assignedSchoolName} · Level {user.level || 'not assigned'}</p>}
          <form onSubmit={submitConcern} className="mt-5 space-y-4">
            <label className="block text-xs font-bold text-slate-700">Issue type
              <select required value={issue} onChange={event => setIssue(event.target.value)} disabled={isSubmitting} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
                <option value="">Select an issue</option>
                <option value="CAMERA_FAILED">Camera failed</option>
                <option value="GPS_UNAVAILABLE">GPS unavailable</option>
                <option value="NETWORK_ISSUE">Network issue</option>
                <option value="FACE_DETECTION_FAILED">Face detection failed</option>
                <option value="LOCATION_PERMISSION">Location permission issue</option>
                <option value="OTHER">Other</option>
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-700">Description
              <textarea required maxLength={4000} rows={5} value={description} onChange={event => setDescription(event.target.value)} disabled={isSubmitting} className="mt-1 w-full resize-y rounded-lg border border-slate-300 px-3 py-2.5 text-sm" placeholder="Describe what happened" />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={networkIssue} onChange={event => setNetworkIssue(event.target.checked)} disabled={isSubmitting} /> Network connectivity is part of this issue
            </label>
            {successMessage && <p role="status" className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900"><CheckCircle2 className="h-4 w-4 shrink-0" />{successMessage}</p>}
            {errorMessage && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{errorMessage}</p>}
            <button type="submit" disabled={isSubmitting || !issue || !description.trim()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {isSubmitting ? 'Submitting...' : 'Submit concern'}
            </button>
          </form>
        </section>

        <section>
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-900">Your concerns</h2>
              <p className="mt-1 text-xs text-slate-500">Status updates and administrator replies appear here.</p>
            </div>
            <span className="text-xs text-slate-500">{concerns.length}</span>
          </div>
          {isLoading && concerns.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500"><Loader2 className="mx-auto h-5 w-5 animate-spin" /><p className="mt-2">Loading your concerns...</p></div>
          ) : concerns.length === 0 ? (
            <div className="mt-4 border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500"><MessageSquare className="mx-auto mb-2 h-5 w-5" />No concerns submitted yet.</div>
          ) : (
            <div className="mt-4 space-y-4">
              {concerns.map(concern => (
                <article key={concern.id} className="border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{concern.issue.replaceAll('_', ' ')}</h3>
                      <p className="mt-1 text-[11px] text-slate-500">{new Date(concern.submittedAt).toLocaleString()} · {concern.schoolName} · Level {concern.level || user?.level || 'not recorded'}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-700">{concern.status}</span>
                  </div>
                  <div className="mt-3 space-y-2">
                    {(concern.messages || []).map((entry, index) => (
                      <div key={`${entry.createdAt}-${index}`} className={`rounded-lg p-3 ${entry.senderRole === 'ADMIN' ? 'bg-emerald-50' : 'bg-slate-50'}`}>
                        <div className="flex justify-between gap-3 text-[10px] font-bold text-slate-600"><span>{entry.senderRole === 'ADMIN' ? 'Admin' : 'You'}</span><time>{new Date(entry.createdAt).toLocaleString()}</time></div>
                        <p className="mt-1 whitespace-pre-wrap text-xs text-slate-800">{entry.message}</p>
                      </div>
                    ))}
                  </div>
                  {!concern.archivedAt && (
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <textarea value={replyDrafts[concern.id] || ''} onChange={event => setReplyDrafts(current => ({ ...current, [concern.id]: event.target.value }))} rows={2} className="min-w-0 flex-1 rounded-lg border border-slate-300 p-2.5 text-xs" placeholder="Add a follow-up message" />
                      <button type="button" onClick={() => void sendFollowUp(concern.id)} disabled={sendingReplyId !== null || !replyDrafts[concern.id]?.trim()} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{sendingReplyId === concern.id ? 'Sending...' : 'Send follow-up'}</button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
          {!isLoading && concerns.length > 0 && (
            <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4">
              <button type="button" onClick={() => setPage(current => Math.max(0, current - 1))} disabled={page === 0} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-40">Previous</button>
              <span className="text-xs text-slate-500">Page {page + 1}</span>
              <button type="button" onClick={() => setPage(current => current + 1)} disabled={!hasMore} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-40">Next</button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
