import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock3, Loader2, ShieldCheck, UserRound, MapPin } from 'lucide-react';
import { AttendanceOverrideRequest } from '../../types';
import { useAuth } from '../../context/AuthContext';

export const ConcernRoom: React.FC = () => {
  const { token } = useAuth();
  const [requests, setRequests] = useState<AttendanceOverrideRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isApprovingId, setIsApprovingId] = useState<string | null>(null);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [responseDraft, setResponseDraft] = useState('');
  const [isSavingReply, setIsSavingReply] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const requestInFlight = useRef(false);

  const loadRequests = async (silent = false, pageToLoad = page) => {
    if (requestInFlight.current) return;
    if (!token) {
      setRequests([]);
      setIsLoading(false);
      return;
    }

    requestInFlight.current = true;
    if (!silent) setIsLoading(true);
    try {
      const response = await fetch(`/api/admin/attendance/override-requests?limit=50&offset=${pageToLoad * 50}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Unable to load concern requests.');
      }
      setRequests(Array.isArray(data.requests) ? data.requests : []);
      setHasMore(Boolean(data.hasMore));
      setMessage(null);
    } catch (error: any) {
      setMessage(error?.message || 'Unable to load the concern room right now.');
      if (!silent) setRequests([]);
    } finally {
      requestInFlight.current = false;
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadRequests();
  }, [token, page]);

  const selectedRequest = requests.find(request => request.id === selectedRequestId) || null;

  const pendingCount = useMemo(
    () => requests.filter((request) => ['PENDING', 'NEW', 'READ'].includes(request.status)).length,
    [requests]
  );

  const handleApprove = async (requestId: string) => {
    if (!token) return;
    setIsApprovingId(requestId);
    setMessage(null);

    try {
      const response = await fetch(`/api/admin/attendance/override-requests/${requestId}/approve`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Unable to approve the concern.');
      }
      setMessage(data.message || 'Attendance concern approved successfully.');
      await loadRequests(true);
    } catch (error: any) {
      setMessage(error?.message || 'Unable to approve this concern right now.');
    } finally {
      setIsApprovingId(null);
    }
  };

  const handleReply = async () => {
    if (!token || !selectedRequest || !responseDraft.trim()) return;
    setIsSavingReply(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/attendance/override-requests/${selectedRequest.id}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: responseDraft.trim() })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to send the response.');
      setResponseDraft('');
      setRequests(current => current.map(request => request.id === data.request?.id ? data.request : request));
      setMessage('Response saved and student notified.');
    } catch (error: any) {
      setMessage(error?.message || 'Unable to send the response.');
    } finally {
      setIsSavingReply(false);
    }
  };

  const handleStatus = async (status: 'PENDING' | 'READ' | 'RESOLVED' | 'ARCHIVED') => {
    if (!token || !selectedRequest) return;
    try {
      const response = await fetch(`/api/admin/attendance/override-requests/${selectedRequest.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to update concern status.');
      setRequests(current => current.map(request => request.id === data.request?.id ? data.request : request));
      setMessage(data.message);
    } catch (error: any) {
      setMessage(error?.message || 'Unable to update concern status.');
    }
  };

  return (
    <section className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-emerald-600">Admin review</p>
            <h1 className="mt-1 text-2xl font-black text-slate-900">Concern Room</h1>
            <p className="mt-1 text-sm text-slate-500">
              Review and respond to student concerns. Attendance override approval remains available for verified check-in issues.
            </p>
          </div>

          <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
            <ShieldCheck className="h-4 w-4" />
            {pendingCount} pending approval{pendingCount === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {message && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
          {message}
        </div>
      )}

      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
          <Loader2 className="mx-auto h-6 w-6 animate-spin text-emerald-600" />
          <p className="mt-3 text-sm font-semibold text-slate-600">Loading concern queue...</p>
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
          <ShieldCheck className="mx-auto h-8 w-8 text-slate-400" />
          <h2 className="mt-3 text-base font-black text-slate-800">No concern requests</h2>
          <p className="mt-1 text-sm text-slate-500">Student attendance issues will appear here when they submit them during check-in.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((request) => (
            <article key={request.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <UserRound className="h-4 w-4 text-emerald-600" />
                    <span className="text-sm font-black text-slate-900">{request.studentName}</span>
                    <span className="text-xs text-slate-500">Index: {request.indexNumber || 'Not recorded'}</span>
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.12em] ${
                      ['PENDING', 'NEW'].includes(request.status)
                        ? 'bg-amber-100 text-amber-800'
                        : ['APPROVED', 'RESOLVED'].includes(request.status)
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-700'
                    }`}>
                      {request.status}
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 text-xs text-slate-600">
                    <div className="rounded-xl bg-slate-50 p-3">
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-slate-500">School</div>
                      <div className="font-bold text-slate-800">{request.schoolName}</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3">
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-slate-500">Issue</div>
                      <div className="font-bold text-slate-800">{request.issue}</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3">
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-slate-500">Current level</div>
                      <div className="font-bold text-slate-800">{request.level ? `Level ${request.level}` : 'Not recorded'}</div>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3">
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-slate-500">Programme</div>
                      <div className="font-bold text-slate-800">{request.programmeName || 'Not recorded'}</div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-slate-500">Problem details</div>
                    <p className="leading-6">{request.problemDescription}</p>
                  </div>

                  <div className="flex flex-wrap gap-3 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-semibold">
                      <Clock3 className="h-3.5 w-3.5" />
                      {new Date(request.submittedAt).toLocaleString()}
                    </span>
                    {typeof request.distanceMeters === 'number' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-semibold">
                        <MapPin className="h-3.5 w-3.5" />
                        {request.distanceMeters}m from school
                      </span>
                    )}
                    {request.networkIssue && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-semibold">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Network issue reported
                      </span>
                    )}
                  </div>
                </div>

                <div className="w-full max-w-xs space-y-3">
                  {request.adminNotes && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-900">
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-emerald-700">Admin notes</div>
                      <p>{request.adminNotes}</p>
                    </div>
                  )}

                  <button type="button" onClick={() => setSelectedRequestId(request.id)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                    {selectedRequestId === request.id ? 'Conversation Open' : 'Open Conversation'}
                  </button>
                  {['PENDING', 'NEW', 'READ'].includes(request.status) ? (
                    <button
                      onClick={() => handleApprove(request.id)}
                      disabled={isApprovingId === request.id}
                      className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-xs font-black text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      {isApprovingId === request.id ? 'Approving...' : 'Approve & Record Attendance'}
                    </button>
                  ) : (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-center text-[11px] font-black text-emerald-900">
                      <div className="flex items-center justify-center gap-2">
                        <CheckCircle2 className="h-4 w-4" />
                        {request.status === 'APPROVED' ? 'Attendance Approved' : request.status}
                      </div>
                    </div>
                  )}
                </div>
              </div>
          </article>
          ))}
        </div>
      )}
      {!isLoading && requests.length > 0 && (
        <div className="flex items-center justify-between border-t border-slate-200 pt-4">
          <button type="button" onClick={() => setPage(current => Math.max(0, current - 1))} disabled={page === 0} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-40">Previous</button>
          <span className="text-xs text-slate-500">Page {page + 1}</span>
          <button type="button" onClick={() => setPage(current => current + 1)} disabled={!hasMore} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-40">Next</button>
        </div>
      )}
      {selectedRequest && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="Concern conversation">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-black text-slate-900">{selectedRequest.studentName} · {selectedRequest.status}</h2>
              <p className="mt-1 text-xs text-slate-500">Index {selectedRequest.indexNumber || 'not recorded'} · {selectedRequest.schoolName} · {selectedRequest.level ? `Level ${selectedRequest.level}` : 'Level not recorded'} · {new Date(selectedRequest.submittedAt).toLocaleString()}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void handleStatus('READ')} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Mark as Read</button>
              {selectedRequest.status === 'RESOLVED' ? (
                <button type="button" onClick={() => void handleStatus('PENDING')} className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-bold text-amber-800">Reopen</button>
              ) : (
                <button type="button" onClick={() => void handleStatus('RESOLVED')} className="rounded-lg border border-emerald-300 px-3 py-2 text-xs font-bold text-emerald-800">Mark Resolved</button>
              )}
              {!selectedRequest.archivedAt && <button type="button" onClick={() => void handleStatus('ARCHIVED')} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Archive</button>}
            </div>
          </div>
          <div className="max-h-80 space-y-3 overflow-y-auto py-4">
            {(selectedRequest.messages || []).map((entry, index) => (
              <div key={`${entry.createdAt}-${index}`} className={`max-w-2xl rounded-lg p-3 ${entry.senderRole === 'ADMIN' ? 'ml-auto bg-emerald-50' : 'bg-slate-50'}`}>
                <div className="flex justify-between gap-4 text-[11px] font-bold text-slate-600"><span>{entry.senderName} · {entry.senderRole}</span><time>{new Date(entry.createdAt).toLocaleString()}</time></div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{entry.message}</p>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-200 pt-4">
            <label htmlFor="concern-admin-response" className="mb-2 block text-xs font-bold text-slate-700">Response</label>
            <textarea id="concern-admin-response" value={responseDraft} onChange={event => setResponseDraft(event.target.value)} rows={3} disabled={Boolean(selectedRequest.archivedAt)} className="w-full rounded-lg border border-slate-300 p-3 text-sm disabled:bg-slate-100" placeholder="Write a response for the student" />
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={() => void handleReply()} disabled={isSavingReply || !responseDraft.trim() || Boolean(selectedRequest.archivedAt)} className="rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{isSavingReply ? 'Sending...' : 'Send Response'}</button>
            </div>
          </div>
        </section>
      )}
    </section>
  );
};
