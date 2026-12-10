import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, FileCheck2, FileText, Loader2, Send, Trash2, Upload, X } from 'lucide-react';
import { School, StudyLevel } from '../../types';
import { useAuth } from '../../context/AuthContext';
import type { IntroductionLetterStudentRow } from '../../utils/introductionLetterPdf';

interface IntroductionLetterRecord {
  id: string;
  schoolId: string;
  schoolName: string;
  level: StudyLevel;
  sourceType: 'TEXT' | 'PDF';
  letterText: string;
  fileName?: string;
  storagePath?: string;
  signatoryName?: string;
  signatoryDesignation?: string;
  isPublished: boolean;
  uploadedBy: string;
  uploadedAt: string;
  updatedAt: string;
}

const LEVELS: StudyLevel[] = [100, 200, 300, 400];
const MAX_PDF_SIZE = 8 * 1024 * 1024;

export const IntroductionLetterManagement: React.FC = () => {
  const { token } = useAuth();
  const [schools, setSchools] = useState<School[]>([]);
  const [letters, setLetters] = useState<IntroductionLetterRecord[]>([]);
  const [schoolId, setSchoolId] = useState('');
  const [level, setLevel] = useState<StudyLevel>(100);
  const [sourceType, setSourceType] = useState<'TEXT' | 'PDF'>('TEXT');
  const [letterText, setLetterText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [signatoryName, setSignatoryName] = useState('');
  const [signatoryDesignation, setSignatoryDesignation] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const currentLetter = useMemo(
    () => letters.find(letter => letter.schoolId === schoolId && letter.level === level),
    [letters, schoolId, level]
  );
  const isDirty = Boolean(
    currentLetter && (
      currentLetter.letterText !== letterText ||
      currentLetter.sourceType !== sourceType ||
      (currentLetter.signatoryName || '') !== signatoryName ||
      (currentLetter.signatoryDesignation || '') !== signatoryDesignation
    ) || Boolean(selectedFile)
  );
  const hasSavedSource = Boolean(currentLetter && (currentLetter.sourceType === 'PDF'
    ? (currentLetter.storagePath || currentLetter.fileName)
    : currentLetter.letterText?.trim()));
  const isStudentVisible = Boolean(currentLetter?.isPublished && hasSavedSource);

  const loadData = async () => {
    setIsLoading(true);
    setError('');
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const [schoolResponse, letterResponse] = await Promise.all([
        fetch('/api/schools', { headers }),
        fetch('/api/admin/introduction-letters', { headers })
      ]);
      const schoolData = await schoolResponse.json().catch(() => ({}));
      const letterData = await letterResponse.json().catch(() => ({}));
      if (!schoolResponse.ok || !letterResponse.ok) throw new Error(letterData.error || schoolData.error || 'Could not load introduction-letter settings.');
      setSchools(schoolData.schools || []);
      setLetters(letterData.letters || []);
      if (!schoolId && schoolData.schools?.length) setSchoolId(schoolData.schools[0].id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load introduction-letter settings.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [token]);

  useEffect(() => {
    setSourceType(currentLetter?.sourceType || 'TEXT');
    setLetterText(currentLetter?.letterText || '');
    setSignatoryName(currentLetter?.signatoryName || '');
    setSignatoryDesignation(currentLetter?.signatoryDesignation || '');
    setSelectedFile(null);
  }, [currentLetter?.id, currentLetter?.updatedAt, schoolId, level]);

  useEffect(() => () => {
    if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const saveDraft = async (): Promise<IntroductionLetterRecord | null> => {
    if (!schoolId || (sourceType === 'TEXT' && !letterText.trim())) {
      setError('Choose a school and provide the approved letter source before saving.');
      return null;
    }
    if (sourceType === 'PDF' && !selectedFile && currentLetter?.sourceType !== 'PDF') {
      setError('Choose the approved PDF file before saving.');
      return null;
    }
    setIsSaving(true);
    setError('');
    setMessage('');
    try {
      let base64: string | undefined;
      if (sourceType === 'PDF' && selectedFile) {
        base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result !== 'string') return reject(new Error('Could not read the selected PDF.'));
            resolve(reader.result.split(',')[1] || '');
          };
          reader.onerror = () => reject(new Error('Could not read the selected PDF.'));
          reader.readAsDataURL(selectedFile);
        });
      }
      const response = await fetch('/api/admin/introduction-letters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          schoolId,
          level,
          sourceType,
          letterText: sourceType === 'TEXT' ? letterText : '',
          signatoryName: sourceType === 'TEXT' ? signatoryName : '',
          signatoryDesignation: sourceType === 'TEXT' ? signatoryDesignation : '',
          fileName: selectedFile?.name,
          base64
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not save the approved wording.');
      const saved = data.letter as IntroductionLetterRecord;
      setLetters(current => [...current.filter(item => item.schoolId !== schoolId || item.level !== level), saved]);
      setMessage('Approved wording saved as a draft. Preview it, then publish when ready.');
      return saved;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the approved wording.');
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const showPreview = async () => {
    if (sourceType === 'TEXT' && !letterText.trim()) {
      setError('Enter the approved letter wording before previewing.');
      return;
    }
    if (sourceType === 'PDF' && !selectedFile && currentLetter?.sourceType !== 'PDF') {
      setError('Choose the approved PDF before previewing.');
      return;
    }
    setBusyAction(true);
    setError('');
    try {
      let targetLetter = currentLetter;
      if (!targetLetter || isDirty) targetLetter = await saveDraft() || undefined;
      if (!targetLetter) return;
      const response = await fetch(`/api/admin/introduction-letters/${encodeURIComponent(targetLetter.id)}/preview`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not load preview data.');
      const { createIntroductionLetterPdf } = await import('../../utils/introductionLetterPdf');
      let sourcePdfBytes: Uint8Array | undefined;
      let logoBytes: Uint8Array | undefined;
      if (data.sourceType === 'PDF') {
        if (data.signedUrl) {
          const pdfResponse = await fetch(data.signedUrl);
          if (!pdfResponse.ok) throw new Error('The approved PDF could not be downloaded.');
          sourcePdfBytes = new Uint8Array(await pdfResponse.arrayBuffer());
        } else if (data.base64) {
          const binary = atob(data.base64);
          sourcePdfBytes = Uint8Array.from(binary, character => character.charCodeAt(0));
        } else {
          throw new Error('The approved PDF is unavailable.');
        }
      } else {
        const logoResponse = await fetch('/logo.png', { cache: 'force-cache' });
        if (!logoResponse.ok) throw new Error('The STS logo could not be loaded.');
        logoBytes = new Uint8Array(await logoResponse.arrayBuffer());
      }
      const pdfBytes = await createIntroductionLetterPdf({
        sourceType: data.sourceType,
        sourcePdfBytes,
        letterText: data.letterText,
        schoolName: data.schoolName,
        level: data.level,
        students: data.students as IntroductionLetterStudentRow[],
        logoBytes,
        signatoryName: data.signatoryName,
        signatoryDesignation: data.signatoryDesignation
      });
      if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(new Blob([new Uint8Array(pdfBytes).buffer as ArrayBuffer], { type: 'application/pdf' })));
      setIsPreviewOpen(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not generate the PDF preview.');
    } finally {
      setBusyAction(false);
    }
  };

  const togglePublished = async () => {
    if (!currentLetter || busyAction) return;
    if (isDirty) {
      setError('Save or preview your edited wording before publishing it.');
      return;
    }
    setBusyAction(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`/api/admin/introduction-letters/${encodeURIComponent(currentLetter.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ isPublished: !currentLetter.isPublished })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not change publication status.');
      setLetters(current => current.map(item => item.id === currentLetter.id ? data.letter : item));
      setMessage(data.letter.isPublished ? 'Letter published for this school and level.' : 'Letter unpublished. Students can no longer download it.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not change publication status.');
    } finally {
      setBusyAction(false);
    }
  };

  const deleteLetter = async () => {
    if (!currentLetter || busyAction || !window.confirm(`Delete the introduction letter for ${currentLetter.schoolName}, Level ${currentLetter.level}? This cannot be undone.`)) return;
    setBusyAction(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`/api/admin/introduction-letters/${encodeURIComponent(currentLetter.id)}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Could not delete this letter.');
      setLetters(current => current.filter(item => item.id !== currentLetter.id));
      setMessage('Introduction letter deleted.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete this letter.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <header>
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-100 text-emerald-800"><FileCheck2 className="h-6 w-6" /></span>
          <div>
            <p className="text-xs font-bold uppercase text-emerald-700">Admin Dashboard</p>
            <h1 className="text-xl font-black text-slate-900 sm:text-2xl">STS Introduction Letter Management</h1>
          </div>
        </div>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
          Choose either the approved letter text or the approved PDF. The app adds the STS crest and heading to typed letters; uploaded PDFs are preserved, with the assigned student names appended. Preview before publishing.
        </p>
      </header>

      {(message || error) && (
        <div className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${error ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`} role={error ? 'alert' : 'status'}>
          {error ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
          {error || message}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)]">
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-black text-slate-900">Letter scope</h2>
          {isLoading ? <p className="text-sm text-slate-500">Loading schools and letters...</p> : (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-bold text-slate-700">
                School
                <select value={schoolId} onChange={event => setSchoolId(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium">
                  {schools.map(school => <option key={school.id} value={school.id}>{school.name}</option>)}
                </select>
              </label>
              <label className="block text-xs font-bold text-slate-700">
                Student level
                <select value={level} onChange={event => setLevel(Number(event.target.value) as StudyLevel)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium">
                  {LEVELS.map(item => <option key={item} value={item}>Level {item}</option>)}
                </select>
              </label>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button type="button" onClick={() => { setSourceType('TEXT'); setSelectedFile(null); }} className={`min-h-10 rounded-lg px-3 py-2 text-xs font-bold ${sourceType === 'TEXT' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'}`}>Type approved letter</button>
            <button type="button" onClick={() => { setSourceType('PDF'); setSelectedFile(null); }} className={`min-h-10 rounded-lg px-3 py-2 text-xs font-bold ${sourceType === 'PDF' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600'}`}>Upload approved PDF</button>
          </div>

          {sourceType === 'TEXT' ? (
            <>
              <label htmlFor="introduction-letter-text" className="block text-xs font-bold text-slate-700">
                Approved letter wording
                <textarea id="introduction-letter-text" required maxLength={20000} rows={16} value={letterText} onChange={event => setLetterText(event.target.value)} placeholder="Paste the complete approved wording, including date, recipient, subject, body, and closing. Keep paragraph breaks as approved." className="mt-1.5 w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm font-normal leading-6 text-slate-800 focus:ring-2 focus:ring-emerald-500" />
                <span className="mt-1 block text-right text-[10px] font-medium text-slate-500">{letterText.length.toLocaleString()} / 20,000</span>
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">Signatory name (optional)<input value={signatoryName} onChange={event => setSignatoryName(event.target.value)} maxLength={120} className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-medium" /></label>
                <label className="block text-xs font-bold text-slate-700">Signatory designation (optional)<input value={signatoryDesignation} onChange={event => setSignatoryDesignation(event.target.value)} maxLength={160} className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-medium" /></label>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
              <label htmlFor="introduction-letter-pdf" className="mb-2 block text-xs font-bold text-slate-700">Approved PDF (maximum 8 MB)</label>
              <input id="introduction-letter-pdf" type="file" accept="application/pdf,.pdf" onChange={async event => {
                const file = event.currentTarget.files?.[0] || null;
                setSelectedFile(null);
                setError('');
                if (!file) return;
                if (file.size > 8 * 1024 * 1024) { setError('PDF files must be 8 MB or smaller.'); return; }
                if (!file.name.toLowerCase().endsWith('.pdf')) { setError('Choose a PDF file only.'); return; }
                const signature = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer());
                if (signature !== '%PDF-') { setError('The selected file is not a valid PDF.'); return; }
                setSelectedFile(file);
              }} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-100 file:px-3 file:py-2 file:text-xs file:font-bold file:text-emerald-900" />
              {selectedFile && <p className="mt-2 text-xs text-slate-600">{selectedFile.name} · {(selectedFile.size / 1024 / 1024).toFixed(2)} MB</p>}
              {currentLetter?.sourceType === 'PDF' && !selectedFile && <p className="mt-2 text-xs text-slate-500">Current PDF: {currentLetter.fileName || 'Approved letter PDF'}</p>}
            </div>
          )}

          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <button type="button" disabled={isSaving || !schoolId || (sourceType === 'PDF' && !selectedFile && currentLetter?.sourceType !== 'PDF')} onClick={() => void saveDraft()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : sourceType === 'PDF' ? <Upload className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
              {isSaving ? 'Saving...' : 'Save as draft'}
            </button>
            <button type="button" disabled={busyAction || (sourceType === 'TEXT' ? !letterText.trim() : (!selectedFile && currentLetter?.sourceType !== 'PDF'))} onClick={() => void showPreview()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              {busyAction ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
              Preview generated PDF
            </button>
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-black text-slate-900">Publication status</h2>
          {currentLetter ? (
            <>
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-sm font-bold text-slate-900">{currentLetter.schoolName} · Level {currentLetter.level}</p>
                <p className="mt-2 text-xs text-slate-500">Last updated {new Date(currentLetter.updatedAt).toLocaleString()}</p>
                <span className={`mt-3 inline-flex rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${isStudentVisible ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
                  {isStudentVisible ? 'Published to students' : hasSavedSource ? 'Draft / unpublished' : currentLetter.sourceType === 'PDF' ? 'PDF required' : 'Approved text required'}
                </span>
                {isDirty && <p className="mt-3 text-xs font-bold text-amber-800">Unsaved changes. Save or preview, then publish the updated source.</p>}
                {currentLetter.sourceType === 'PDF' && <p className="mt-3 text-xs text-slate-600">The uploaded PDF is preserved, and the assigned student names are added at the end.</p>}
              </div>
              <button type="button" disabled={busyAction || isDirty || !hasSavedSource} onClick={() => void togglePublished()} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
                <Send className="h-4 w-4" /> {!hasSavedSource ? 'Save a source before publishing' : currentLetter.isPublished ? 'Unpublish' : 'Publish letter'}
              </button>
              <button type="button" disabled={busyAction} onClick={() => void deleteLetter()} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                <Trash2 className="h-4 w-4" /> Delete letter
              </button>
            </>
          ) : (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No letter source is saved for this school and level yet.</p>
          )}
        </div>
      </div>

      {isPreviewOpen && previewUrl && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-3 sm:p-6">
          <div className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-bold text-slate-900">Generated letter and assigned-student list</h2>
              <button type="button" onClick={() => setIsPreviewOpen(false)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="Close PDF preview"><X className="h-5 w-5" /></button>
            </div>
            <iframe title="Generated STS introduction letter PDF preview" src={previewUrl} className="min-h-0 flex-1" />
          </div>
        </div>
      )}
    </section>
  );
};
