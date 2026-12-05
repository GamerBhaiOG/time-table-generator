import React, { useEffect, useState } from 'react';
import {
  X,
  Settings as SettingsIcon,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  ExternalLink,
  Sun,
  Moon,
} from 'lucide-react';
import { useStore } from '../store';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface SettingsStatus {
  hasGeminiApiKey: boolean;
  maskedKey: string | null;
  source: 'settings' | 'env' | null;
}

export default function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const { uiTheme, setUiTheme } = useStore();
  const [status, setStatus] = useState<SettingsStatus | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loadSettings = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/settings');
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Failed to load settings.');
      }
      setStatus(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load settings.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setApiKeyInput('');
    setShowKey(false);
    setSuccessMessage(null);
    loadSettings();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setError('Please enter your Gemini API key.');
      return;
    }

    setIsSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geminiApiKey: trimmed }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Failed to save Gemini API key.');
      }
      setStatus({
        hasGeminiApiKey: Boolean(body.hasGeminiApiKey),
        maskedKey: body.maskedKey ?? null,
        source: body.source ?? 'settings',
      });
      setApiKeyInput('');
      setShowKey(false);
      setSuccessMessage('Gemini API key saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save Gemini API key.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveKey = async () => {
    setIsDeleting(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const res = await fetch('/api/settings/gemini-key', {
        method: 'DELETE',
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Failed to remove Gemini API key.');
      }
      setStatus({
        hasGeminiApiKey: Boolean(body.hasGeminiApiKey),
        maskedKey: body.maskedKey ?? null,
        source: body.source ?? null,
      });
      setSuccessMessage(
        body.hasGeminiApiKey
          ? 'Saved key removed. Falling back to environment GEMINI_API_KEY.'
          : 'Gemini API key removed.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove Gemini API key.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <SettingsIcon size={18} />
            </div>
            <div>
              <h2
                id="settings-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Settings
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Configure Gemini AI integration & workspace preferences
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close settings"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-6 max-h-[80vh] overflow-y-auto">
          {/* Gemini API Key Section */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound size={16} className="text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Gemini API Key
                </h3>
              </div>

              {isLoading ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 size={12} className="animate-spin" />
                  Checking...
                </span>
              ) : status?.hasGeminiApiKey ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 size={12} />
                  Configured ({status.source === 'settings' ? 'Saved' : '.env'})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  <AlertCircle size={12} />
                  Not Configured
                </span>
              )}
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Required for AI Timetable Image Import. Your key is stored locally on this server in{' '}
              <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px]">
                data/settings.json
              </code>{' '}
              and never exposed in the browser.
            </p>

            {status?.hasGeminiApiKey && status.maskedKey && (
              <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <div className="min-w-0">
                  <div className="text-[11px] uppercase tracking-wider font-medium text-slate-500 dark:text-slate-400">
                    Active Key ({status.source === 'settings' ? 'App Settings' : 'Environment'})
                  </div>
                  <div className="text-xs font-mono text-slate-800 dark:text-slate-200 truncate">
                    {status.maskedKey}
                  </div>
                </div>

                {status.source === 'settings' && (
                  <button
                    type="button"
                    onClick={handleRemoveKey}
                    disabled={isDeleting}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors disabled:opacity-50 shrink-0"
                  >
                    {isDeleting ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                    Remove
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleSaveKey} className="space-y-2.5">
              <label
                htmlFor="gemini-api-key-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {status?.hasGeminiApiKey ? 'Update Gemini API Key' : 'Enter Gemini API Key'}
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    id="gemini-api-key-input"
                    type={showKey ? 'text' : 'password'}
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="AIzaSy..."
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full pl-3 pr-9 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isSaving || !apiKeyInput.trim()}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 shrink-0"
                >
                  {isSaving && <Loader2 size={14} className="animate-spin" />}
                  Save Key
                </button>
              </div>
            </form>

            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Get a free Gemini API key from Google AI Studio
              <ExternalLink size={12} />
            </a>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMessage && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                <span>{successMessage}</span>
              </div>
            )}
          </section>

          {/* Appearance Section */}
          <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Appearance
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setUiTheme('light')}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  uiTheme === 'light'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Sun size={15} />
                Light Mode
              </button>
              <button
                type="button"
                onClick={() => setUiTheme('dark')}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  uiTheme === 'dark'
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Moon size={15} />
                Dark Mode
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
