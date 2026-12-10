/**
 * STS Management System
 * System Security & Audit Log Stream
 */

import React, { useState, useEffect } from 'react';
import { AuditLog } from '../../types';
import { ShieldAlert, RefreshCw, Clock, UserCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const AuditLogs: React.FC = () => {
  const { token } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchAuditLogs();
  }, [token]);

  const fetchAuditLogs = async () => {
    try {
      setIsLoading(true);
      const res = await fetch('/api/audit-logs', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
      }
    } catch (err) {
      console.error('Failed to fetch audit logs:', err);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex items-center justify-between">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-emerald-600" />
            System Audit Trail &amp; Security Logs
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Immutable log of user logins, registrations, approvals, and geofence check-in events.
          </p>
        </div>

        <button
          onClick={fetchAuditLogs}
          className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/50 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                <th className="p-4">Timestamp</th>
                <th className="p-4">User &amp; Role</th>
                <th className="p-4">Action</th>
                <th className="p-4">Event Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map(log => (
                <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                  <td className="p-4 font-mono text-slate-500">
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td className="p-4">
                    <span className="font-bold text-slate-900 block">{log.userName}</span>
                    <span className="text-[10px] font-semibold text-emerald-700 uppercase">
                      {log.userRole}
                    </span>
                  </td>
                  <td className="p-4 font-mono font-bold text-emerald-700">{log.action}</td>
                  <td className="p-4 text-slate-700">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
