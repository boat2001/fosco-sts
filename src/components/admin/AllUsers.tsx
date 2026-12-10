/**
 * STS Management System
 * Admin All Registered Users View
 *
 * Displays every registered account on the portal (both students and admins)
 * so the administrator can see ALL users, not just the currently visible ones.
 */

import React, { useState, useEffect } from 'react';
import { User } from '../../types';
import { UserAvatar } from '../common/UserAvatar';
import { useAuth } from '../../context/AuthContext';
import { fetchAdminJson, getCachedAdminData } from '../../utils/adminData';
import {
  Users,
  Search,
  ShieldCheck,
  GraduationCap,
  RefreshCw,
  UserCheck,
  XCircle,
  AlertOctagon,
  Clock,
  Mail,
  Phone,
  School as SchoolIcon,
  Trash2,
  AlertTriangle,
  Check,
  X
} from 'lucide-react';

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  'APPROVED': { label: 'Approved', className: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80' },
  'PENDING APPROVAL': { label: 'Pending Approval', className: 'bg-amber-50 text-amber-700 border border-amber-200/80' },
  'REJECTED': { label: 'Rejected', className: 'bg-rose-50 text-rose-700 border border-rose-200/80' },
  'SUSPENDED': { label: 'Suspended', className: 'bg-slate-100 text-slate-700 border border-slate-200' }
};

export const AllUsers: React.FC = () => {
  const { token } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'STUDENT' | 'ADMIN'>('ALL');
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');

  const loadUsers = async () => {
    if (!token) return;
    const cached = getCachedAdminData<{ users: User[] }>('/api/users');
    if (cached) setUsers(cached.users || []);
    setLoading(!cached);
    setLoadError('');
    try {
      const data = await fetchAdminJson<{ users: User[] }>('/api/users', token);
      setUsers(data.users || []);
    } catch (err) {
      setLoadError('Unable to load user records. Check your connection. Retrying automatically...');
      console.warn('Unable to load all users from server:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [token]);

  // No automatic polling: reload only through an explicit action or page navigation.

  const students = users.filter(u => u.role === 'STUDENT');
  const admins = users.filter(u => u.role === 'ADMIN');

  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      `${u.firstName} ${u.middleName || ''} ${u.lastName} ${u.studentId || ''} ${u.indexNumber || ''} ${u.email} ${u.phone || ''}`
        .toLowerCase()
        .includes(searchQuery.toLowerCase());
    const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

const formatDate = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
    } catch {
      return iso;
    }
  };

  const handleDeleteUser = async () => {
    if (!userToDelete) return;
    setIsDeleting(true);
    setDeleteMessage(null);
    try {
      const res = await fetch(`/api/users/${userToDelete.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ adminName: 'System Administrator' })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setUsers(prev => prev.filter(u => u.id !== userToDelete.id));
        setUserToDelete(null);
        setDeleteMessage(data.message || 'User account deleted successfully.');
      } else {
        setDeleteMessage(data.error || 'Failed to delete user. Please try again.');
      }
    } catch (err) {
      console.error('Failed to delete user:', err);
      setDeleteMessage('Network error — failed to delete user. Please try again.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-emerald-600" />
            All Registered Platform Users
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Complete list of every account registered on the platform — students and system administrators.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Name, Student ID, Index, Email..."
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:ring-2 focus:ring-emerald-500 bg-white"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as any)}
            className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-emerald-500 text-slate-700"
          >
            <option value="ALL">All Roles ({users.length})</option>
            <option value="STUDENT">Students ({students.length})</option>
            <option value="ADMIN">Admins ({admins.length})</option>
          </select>

          <button
            onClick={loadUsers}
            className="px-3 py-2 text-xs font-bold rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 flex items-center gap-1.5 transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-emerald-600 to-teal-600 rounded-2xl p-5 text-white shadow-sm">
          <div className="flex items-center gap-2 text-emerald-100 text-xs font-bold uppercase tracking-wider">
            <Users className="w-4 h-4" /> Total Users
          </div>
          <div className="text-3xl font-black mt-2">{users.length}</div>
        </div>
        <div className="bg-gradient-to-br from-sky-600 to-blue-600 rounded-2xl p-5 text-white shadow-sm">
          <div className="flex items-center gap-2 text-sky-100 text-xs font-bold uppercase tracking-wider">
            <GraduationCap className="w-4 h-4" /> Students
          </div>
          <div className="text-3xl font-black mt-2">{students.length}</div>
        </div>
        <div className="bg-gradient-to-br from-violet-600 to-purple-600 rounded-2xl p-5 text-white shadow-sm">
          <div className="flex items-center gap-2 text-violet-100 text-xs font-bold uppercase tracking-wider">
            <ShieldCheck className="w-4 h-4" /> Admins
          </div>
          <div className="text-3xl font-black mt-2">{admins.length}</div>
        </div>
        <div className="bg-gradient-to-br from-amber-500 to-orange-500 rounded-2xl p-5 text-white shadow-sm">
          <div className="flex items-center gap-2 text-amber-100 text-xs font-bold uppercase tracking-wider">
            <Clock className="w-4 h-4" /> Pending Approval
          </div>
          <div className="text-3xl font-black mt-2">
            {students.filter(s => s.status === 'PENDING APPROVAL').length}
          </div>
        </div>
      </div>

      {/* Table Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50/50 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                <th className="p-4">User</th>
                <th className="p-4">Role</th>
                <th className="p-4">Student ID / Index</th>
                <th className="p-4">Department &amp; Programme</th>
<th className="p-4">Assigned School</th>
                <th className="p-4">Status</th>
                <th className="p-4">Registered Date</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-slate-400">
                    Loading registered users...
                  </td>
                </tr>
              ) : loadError && !users.length ? (
                <tr><td colSpan={8} className="text-center py-12 text-rose-600">{loadError}</td></tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-slate-400">
                    No registered users found matching current filters.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/60 transition-colors">
                    {/* User */}
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          src={user.profilePhotoUrl}
                          name={`${user.firstName} ${user.lastName}`}
                          size="md"
                        />
                        <div>
                          <div className="font-bold text-slate-900 text-sm">
                            {user.firstName} {user.middleName} {user.lastName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono flex items-center gap-1">
                            <Mail className="w-3 h-3" /> {user.email}
                          </div>
                          {user.phone && (
                            <div className="text-[10px] text-slate-400 flex items-center gap-1">
                              <Phone className="w-3 h-3" /> {user.phone}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Role */}
                    <td className="p-4">
                      {user.role === 'ADMIN' ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-violet-50 text-violet-700 border border-violet-200/80 font-bold text-xs">
                          <ShieldCheck className="w-3.5 h-3.5" /> Admin
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-sky-50 text-sky-700 border border-sky-200/80 font-bold text-xs">
                          <GraduationCap className="w-3.5 h-3.5" /> Student
                        </span>
                      )}
                    </td>

                    {/* Student ID & Index */}
                    <td className="p-4">
                      <div className="font-mono font-bold text-emerald-700 text-xs">
                        {user.studentId || '—'}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        Index: {user.indexNumber || '—'}
                      </div>
                    </td>

                    {/* Dept & Programme */}
                    <td className="p-4">
                      <div className="font-bold text-slate-800">{user.programmeName || '—'}</div>
                      <div className="text-[11px] text-slate-500">{user.departmentName || '—'}</div>
                    </td>

                    {/* Assigned School */}
                    <td className="p-4">
                      {user.assignedSchoolName ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-bold text-xs">
                          <SchoolIcon className="w-3.5 h-3.5 text-emerald-600" />
                          {user.assignedSchoolName}
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-700 border border-amber-200/80 font-semibold text-[11px]">
                          Unassigned
                        </span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="p-4">
                      {user.role === 'ADMIN' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-bold text-[11px] w-max">
                          <UserCheck className="w-3.5 h-3.5" /> Active
                        </span>
                      ) : (
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold text-[11px] w-max ${STATUS_STYLES[user.status || 'PENDING APPROVAL']?.className || 'bg-slate-100 text-slate-700 border border-slate-200'}`}>
                          {user.status === 'APPROVED' && <UserCheck className="w-3.5 h-3.5" />}
                          {user.status === 'REJECTED' && <XCircle className="w-3.5 h-3.5" />}
                          {user.status === 'SUSPENDED' && <AlertOctagon className="w-3.5 h-3.5" />}
                          {STATUS_STYLES[user.status || 'PENDING APPROVAL']?.label || user.status}
                        </span>
                      )}
                    </td>

                    {/* Registered Date */}
                    <td className="p-4 text-slate-600 font-mono text-[11px]">
                      {formatDate(user.createdAt)}
                    </td>

                    {/* Actions */}
                    <td className="p-4 text-right">
                      <button
                        onClick={() => {
                          setDeleteMessage(null);
                          setUserToDelete(user);
                        }}
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Delete User Account (Permanent)"
                        disabled={user.email === 'admin@sts.edu'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* DELETE USER CONFIRMATION MODAL */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-rose-950/70 backdrop-blur-sm animate-in fade-in">
          <div className="max-w-md w-full bg-white rounded-3xl shadow-2xl border border-rose-200 overflow-hidden">
            <div className="bg-gradient-to-r from-rose-700 to-red-600 p-6 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-6 h-6 text-yellow-300" />
                <div>
                  <h3 className="font-bold text-lg">Delete User Account</h3>
                  <p className="text-xs text-rose-100">Permanent action — cannot be undone</p>
                </div>
              </div>
              <button
                onClick={() => { setUserToDelete(null); setDeleteMessage(null); }}
                className="p-1 rounded-full hover:bg-white/20 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-center gap-4">
                <UserAvatar
                  src={userToDelete.profilePhotoUrl}
                  name={`${userToDelete.firstName} ${userToDelete.lastName}`}
                  size="lg"
                  className="rounded-xl border-2 border-rose-400"
                />
                <div>
                  <h4 className="font-bold text-sm text-slate-900">
                    {userToDelete.firstName} {userToDelete.middleName} {userToDelete.lastName}
                  </h4>
                  <div className="text-xs text-slate-500 font-mono">{userToDelete.email}</div>
                  <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                    {userToDelete.studentId || '—'} {userToDelete.role === 'ADMIN' ? '• Admin' : ''}
                  </div>
                </div>
              </div>

              <p className="text-sm text-slate-700 leading-relaxed">
                This will <strong>permanently delete</strong> this account and all associated records
                (attendance, assignments, class memberships, notifications, and certificates).
                This action cannot be undone.
              </p>

              {deleteMessage && (
                <div className={`p-3 rounded-xl text-xs font-bold ${deleteMessage.includes('successfully') || deleteMessage.startsWith('User') ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                  {deleteMessage}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  onClick={() => { setUserToDelete(null); setDeleteMessage(null); }}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteUser}
                  disabled={isDeleting}
                  className="px-5 py-2.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-md transition-all flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  {isDeleting ? 'Deleting...' : deleteMessage && deleteMessage.includes('successfully') ? <><Check className="w-4 h-4" /> Done</> : 'Permanently Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
