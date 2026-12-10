import React, { useEffect, useState } from 'react';
import { Loader2, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { PresentationAssessment, PresentationAssessmentItem, StudyLevel } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { fetchAdminJson, getCachedAdminData } from '../../utils/adminData';

const LEVELS: StudyLevel[] = [100, 200, 300, 400];
type DraftItem = Omit<PresentationAssessmentItem, 'id' | 'order'> & { id: string };

export const PresentationSettings: React.FC = () => {
  const { token } = useAuth();
  const [assessments, setAssessments] = useState<PresentationAssessment[]>([]);
  const [level, setLevel] = useState<StudyLevel>(100);
  const [title, setTitle] = useState('');
  const [totalMaximumMark, setTotalMaximumMark] = useState(20);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [active, setActive] = useState(true);
  const [message, setMessage] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const load = async () => {
    if (!token) return;
    const cached = getCachedAdminData<{ assessments: PresentationAssessment[] }>('/api/presentation-assessments');
    if (cached) setAssessments(cached.assessments || []);
    setIsLoading(!cached);
    try {
      const data = await fetchAdminJson<{ assessments: PresentationAssessment[] }>('/api/presentation-assessments', token);
      setAssessments(data.assessments || []);
    } catch { setMessage('Unable to load assessments. Check your connection. Retrying automatically...'); }
    finally { setIsLoading(false); }
  };
  useEffect(() => { load().catch(() => setMessage('Unable to load assessments.')); }, [token]);

  const addItem = () => setItems(current => [...current, { id: `item-${Date.now()}-${current.length}`, title: '', maximumMark: 0 }]);
  const updateItem = (id: string, field: 'title' | 'maximumMark', value: string) => setItems(current => current.map(item => item.id === id ? { ...item, [field]: field === 'maximumMark' ? Number(value) : value } : item));
  const itemTotal = items.reduce((sum, item) => sum + (Number(item.maximumMark) || 0), 0);

  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setMessage('');
    if (!title.trim()) { setMessage('Assessment title is required.'); return; }
    if (items.length === 0) { setMessage('Add at least one assessment item before saving.'); return; }
    const itemTotal = items.reduce((sum, item) => sum + (Number(item.maximumMark) || 0), 0);
    if (itemTotal !== totalMaximumMark) { setMessage(`Assessment item total (${itemTotal}) must match the total maximum mark (${totalMaximumMark}).`); return; }
    setIsSaving(true);
    try {
    const response = await fetch(editingId ? `/api/presentation-assessments/${editingId}` : '/api/presentation-assessments', { method: editingId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(editingId ? { title, totalMaximumMark, items, active } : { level, title, totalMaximumMark, items, active }) });
    const data = await response.json();
    if (!response.ok) { setMessage(data.error || 'Unable to save assessment.'); return; }
    setMessage(editingId ? 'Assessment updated.' : 'Assessment saved.'); setEditingId(null); setTitle(''); setItems([]); await load();
    } catch { setMessage('Unable to save assessment. Check your connection and try again.'); }
    finally { setIsSaving(false); }
  };

  const edit = (assessment: PresentationAssessment) => {
    setEditingId(assessment.id);
    setLevel(assessment.level);
    setTitle(assessment.title);
    setTotalMaximumMark(assessment.totalMaximumMark);
    setItems(assessment.items.map(item => ({ id: item.id, title: item.title, maximumMark: item.maximumMark })));
    setActive(assessment.active);
    setMessage('Editing assessment. Save to apply your changes.');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setTitle('');
    setItems([]);
    setActive(true);
    setMessage('');
  };

  const remove = async (assessment: PresentationAssessment) => {
    if (!window.confirm('Are you sure you want to delete this assessment configuration?')) return;
    setDeletingId(assessment.id);
    setMessage('');
    try {
      const response = await fetch(`/api/presentation-assessments/${assessment.id}`, { method: 'DELETE', headers });
      const data = await response.json().catch(() => ({}));
      setMessage(response.ok ? 'Assessment configuration deleted.' : (data.error || 'Unable to delete assessment configuration.'));
      if (response.ok) await load();
    } catch {
      setMessage('Network error. Assessment configuration could not be deleted.');
    } finally {
      setDeletingId(null);
    }
  };

  return <section className="space-y-6">
    <div><p className="text-xs font-bold uppercase tracking-widest text-emerald-600">Presentation assessments</p><h1 className="mt-1 text-2xl font-black text-slate-900">Assessment Settings</h1><p className="mt-1 text-sm text-slate-500">Configure the item structure supervisors will use for each level.</p></div>
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <form onSubmit={save} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2"><select value={level} onChange={event => setLevel(Number(event.target.value) as StudyLevel)} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm">{LEVELS.map(item => <option key={item} value={item}>Level {item}</option>)}</select><input required value={title} onChange={event => setTitle(event.target.value)} placeholder="Assessment title" className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm" /></div>
        <div className="mt-4 flex items-center justify-between"><label className="text-xs font-bold text-slate-600">Total maximum mark <input required min="0" type="number" value={totalMaximumMark} onChange={event => setTotalMaximumMark(Number(event.target.value))} className="ml-2 w-20 rounded-lg border border-slate-300 px-2 py-1" /></label><label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)} /> Active</label></div>
        <div className="mt-5 flex items-center justify-between"><h2 className="text-sm font-black">Assessment items</h2><button type="button" onClick={addItem} className="flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-2 text-xs font-bold"><Plus className="h-3.5 w-3.5" /> Add item</button></div>
        <div className="mt-3 space-y-2">{items.map(item => <div key={item.id} className="flex gap-2"><input required value={item.title} onChange={event => updateItem(item.id, 'title', event.target.value)} placeholder="Item name" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" /><input required min="0" type="number" value={item.maximumMark} onChange={event => updateItem(item.id, 'maximumMark', event.target.value)} className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm" /><button type="button" aria-label="Remove item" onClick={() => setItems(current => current.filter(entry => entry.id !== item.id))} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button></div>)}</div>
        <div className={`mt-4 rounded-xl px-3 py-2 text-xs font-bold ${itemTotal === totalMaximumMark ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>Item total: {itemTotal} / {totalMaximumMark}</div>{message && <p className="mt-3 text-xs font-semibold text-slate-600">{message}</p>}<div className="mt-4 flex gap-2"><button className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white"><Save className="h-4 w-4" /> {editingId ? 'Update configuration' : 'Save configuration'}</button>{editingId && <button type="button" onClick={cancelEdit} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-600">Cancel</button>}</div>
      </form>
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-200 px-5 py-4"><h2 className="text-sm font-black">Saved configurations</h2></div><div className="divide-y divide-slate-100">{isLoading ? <p className="p-5 text-sm text-slate-500">Loading assessments...</p> : assessments.length === 0 ? <p className="p-5 text-sm text-slate-500">No assessment configurations have been created.</p> : assessments.map(assessment => <div key={assessment.id} className="px-5 py-4"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-bold">Level {assessment.level}: {assessment.title}</p><p className="mt-1 text-xs text-slate-500">{assessment.items.length} items · {assessment.totalMaximumMark} maximum</p></div><div className="flex items-center gap-2"><span className={assessment.active ? 'text-emerald-600' : 'text-slate-400'}>{assessment.active ? 'Active' : 'Inactive'}</span><button type="button" onClick={() => edit(assessment)} className="flex items-center gap-1 rounded-lg border border-emerald-200 px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50"><Pencil className="h-3.5 w-3.5" /> Edit</button><button type="button" disabled={deletingId === assessment.id} onClick={() => remove(assessment)} className="flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-60">{deletingId === assessment.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} {deletingId === assessment.id ? 'Deleting...' : 'Delete'}</button></div></div></div>)}</div></div>
    </div>
  </section>;
};
