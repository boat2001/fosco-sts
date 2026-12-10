import React, { useEffect, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { PwaInstallState, promptPwaInstall, subscribePwaInstall } from '../../utils/pwaInstall';

const INITIAL_STATE: PwaInstallState = { canPrompt: false, installed: false, isIos: false };

export const PwaInstallButton: React.FC = () => {
  const [installState, setInstallState] = useState(INITIAL_STATE);
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [isPrompting, setIsPrompting] = useState(false);

  useEffect(() => subscribePwaInstall(setInstallState), []);

  if (installState.installed) {
    return <p role="status" className="text-xs font-semibold text-emerald-700">STS app is installed on this device.</p>;
  }

  const handleInstall = async () => {
    if (!installState.canPrompt) {
      setShowInstallHelp(true);
      return;
    }
    setIsPrompting(true);
    try {
      await promptPwaInstall();
    } finally {
      setIsPrompting(false);
    }
  };

  return (
    <>
      <button type="button" onClick={() => void handleInstall()} disabled={isPrompting} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 px-4 py-3 text-sm font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60">
        <Download className="h-4 w-4" />
        {isPrompting ? 'Opening install prompt...' : 'Install App'}
      </button>

      {showInstallHelp && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4" role="presentation" onClick={() => setShowInstallHelp(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="install-help-title" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl" onClick={event => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <h2 id="install-help-title" className="text-base font-black text-slate-900">Install STS on this device</h2>
              <button type="button" onClick={() => setShowInstallHelp(false)} aria-label="Close instructions" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
            </div>
            {installState.isIos ? (
              <ol className="mt-4 space-y-3 text-sm text-slate-700">
                <li className="flex gap-2"><span className="font-bold">1.</span><span>In Safari, tap the Share button <Share2 className="inline h-4 w-4 align-text-bottom" />.</span></li>
                <li><span className="font-bold">2.</span> Choose <strong>Add to Home Screen</strong>.</li>
                <li><span className="font-bold">3.</span> Tap <strong>Add</strong> to finish.</li>
              </ol>
            ) : (
              <div className="mt-4 space-y-3 text-sm text-slate-700">
                <p>Open this page in your browser’s main menu and choose <strong>Install app</strong> or <strong>Add to Home Screen</strong>.</p>
                <p>If neither option appears, installable web apps are not supported in this browser. Open STS in an up-to-date Chrome, Edge, or Safari browser.</p>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
};