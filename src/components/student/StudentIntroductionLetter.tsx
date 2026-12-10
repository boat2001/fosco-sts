import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Download, FileText, Loader2, RefreshCw, School } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { IntroductionLetterStudentRow } from '../../utils/introductionLetterPdf';

interface LetterAvailability {
  available: boolean;
  schoolName: string | null;
  level: number | null;
}

interface StudentIntroductionLetterProps {
  onBack: () => void;
}

export const StudentIntroductionLetter: React.FC<StudentIntroductionLetterProps> = ({ onBack }) => {
  const { token } = useAuth();
  const [availability, setAvailability] = useState<LetterAvailability | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState('');

  const loadAvailability = async (showLoadingIndicator = true) => {
    if (showLoadingIndicator) setIsLoading(true);
    setError('');
    try {
      const response = await fetch('/api/student/introduction-letter', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: 'no-store'
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to check letter availability.');
      setAvailability(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to check letter availability.');
    } finally {
      if (showLoadingIndicator) setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadAvailability(true);
    const refreshWhenActive = () => {
      if (document.visibilityState === 'visible') void loadAvailability(false);
    };
    const timer = window.setInterval(refreshWhenActive, 15000);
    window.addEventListener('focus', refreshWhenActive);
    document.addEventListener('visibilitychange', refreshWhenActive);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshWhenActive);
      document.removeEventListener('visibilitychange', refreshWhenActive);
    };
  }, [token]);

  const downloadLetter = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    setError('');
    try {
      const response = await fetch('/api/student/introduction-letter/download', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'The PDF could not be prepared. Please try again.');

      const { createIntroductionLetterPdf } = await import('../../utils/introductionLetterPdf');
        const students = data.students as IntroductionLetterStudentRow[];
        let sourcePdfBytes: Uint8Array | undefined;
        let logoBytes: Uint8Array | undefined;
      if (data.sourceType === 'PDF') {
        if (data.signedUrl) {
          const pdfResponse = await fetch(data.signedUrl);
          if (!pdfResponse.ok) throw new Error('The approved PDF could not be downloaded. Please try again.');
          sourcePdfBytes = new Uint8Array(await pdfResponse.arrayBuffer());
        } else if (data.base64) {
          const binary = atob(data.base64);
          sourcePdfBytes = Uint8Array.from(binary, character => character.charCodeAt(0));
        } else {
          throw new Error('The approved PDF is unavailable. Contact your administrator.');
        }
      } else {
        const logoResponse = await fetch('/logo.png', { cache: 'force-cache' });
        if (!logoResponse.ok) throw new Error('The STS logo could not be loaded. Please try again.');
        logoBytes = new Uint8Array(await logoResponse.arrayBuffer());
      }
      const finalPdf = await createIntroductionLetterPdf({
        sourceType: data.sourceType,
        sourcePdfBytes,
        letterText: data.letterText,
        schoolName: data.schoolName,
        level: data.level,
        students,
        logoBytes,
        signatoryName: data.signatoryName,
        signatoryDesignation: data.signatoryDesignation
      });
      const blob = new Blob([new Uint8Array(finalPdf).buffer as ArrayBuffer], { type: 'application/pdf' });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = data.fileName || 'STS_Introduction_Letter.pdf';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The PDF could not be prepared. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <section className="mx-auto max-w-3xl space-y-6 pb-24">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm font-bold text-emerald-800 hover:text-emerald-950">
        <ArrowLeft className="h-4 w-4" /> Back to overview
      </button>

      <header className="rounded-2xl bg-emerald-950 p-6 text-white sm:p-8">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-white/10 text-amber-300">
            <FileText className="h-6 w-6" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase text-emerald-200">STS Programme</p>
            <h1 className="text-xl font-black sm:text-2xl">STS Introduction Letter</h1>
          </div>
        </div>
      </header>

      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <p className="text-sm leading-6 text-slate-700">
          Below is the official STS introduction letter that must be sent to your assigned school by the Lead Mentee. This letter has been approved by the STS Coordinator.
        </p>
        <p className="text-sm leading-6 text-slate-700">
          Please download the PDF document and ensure that it is submitted to your assigned school as required.
        </p>

        <div className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
          <div className="flex items-start gap-3">
            <School className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div>
              <p className="text-[10px] font-bold uppercase text-slate-500">Assigned school</p>
              <p className="text-sm font-bold text-slate-900">{availability?.schoolName || 'Not assigned'}</p>
            </div>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase text-slate-500">Academic level</p>
            <p className="text-sm font-bold text-slate-900">{availability?.level ? `Level ${availability.level}` : 'Not assigned'}</p>
          </div>
        </div>

        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold leading-6 text-amber-950">
          The Lead Mentee is responsible for submitting this letter to the assigned school.
        </p>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking PDF availability...
          </div>
        ) : availability?.available ? (
          <button
            type="button"
            onClick={downloadLetter}
            disabled={isDownloading}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60 sm:w-auto"
          >
            {isDownloading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Download className="h-5 w-5" />}
            {isDownloading ? 'Preparing PDF...' : 'Get the PDF Now'}
          </button>
        ) : (
          <div className="space-y-3">
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              {availability?.schoolName
                ? 'The introduction letter for your school and level has not been published yet. Please check again later or contact your STS administrator.'
                : 'Your school and level assignment is not available yet. Contact your STS administrator to confirm your placement.'}
            </p>
            <button type="button" onClick={() => void loadAvailability(true)} disabled={isLoading} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh availability
            </button>
          </div>
        )}
      </div>
    </section>
  );
};