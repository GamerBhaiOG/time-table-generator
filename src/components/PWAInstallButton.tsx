import { useState } from 'react';
import { Download, Monitor, Smartphone, X, Copy, Check } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be restricted in some preview frames
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="px-2.5 sm:px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
        title="Install Timetable Studio on Mobile or PC"
      >
        <Download size={15} className="shrink-0" />
        <span className="hidden sm:inline">Install App</span>
        <span className="sm:hidden">Install</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xl">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Install Timetable Studio App
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            {isInIframe && (
              <div className="mb-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                Preview window blocks direct app installation. Open your{' '}
                <strong>Shared App URL</strong> directly in Chrome, Edge, or Safari to install it on
                your home screen or desktop.
              </div>
            )}

            <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
              {isIOS ? (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 mb-1.5">
                    <Smartphone size={14} className="text-indigo-600" />
                    <span>iPhone / iPad (Safari)</span>
                  </div>
                  <ol className="space-y-1 list-decimal list-inside">
                    <li>
                      Tap the <strong>Share</strong> icon in Safari.
                    </li>
                    <li>
                      Scroll down and tap <strong>Add to Home Screen</strong>.
                    </li>
                    <li>
                      Tap <strong>Add</strong> to install.
                    </li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 mb-1">
                      <Smartphone size={14} className="text-indigo-600" />
                      <span>Android Mobile (Chrome)</span>
                    </div>
                    <p>
                      Open the app URL in Chrome, tap <strong>⋮ Menu</strong> (top right), then tap{' '}
                      <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 mb-1">
                      <Monitor size={14} className="text-indigo-600" />
                      <span>Windows / Mac PC (Chrome or Edge)</span>
                    </div>
                    <p>
                      Open the app URL in a browser tab, click the <strong>Install icon</strong> in
                      the right side of the address bar, and click <strong>Install</strong>.
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="flex-1 py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-1.5"
              >
                {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                <span>{copied ? 'Link Copied' : 'Copy Current Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex-1 py-2 px-3 rounded-lg bg-slate-900 dark:bg-indigo-600 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-indigo-500 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
