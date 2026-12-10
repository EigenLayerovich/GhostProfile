import React, { useEffect, useState } from 'react';
import { Cookie, Copy, Download, Upload } from 'lucide-react';
import type { ProfileRecord } from '@shared/types';
import { ModalDialog } from './ModalDialog';

interface CookieModalProps {
  open: boolean;
  profile: ProfileRecord | null;
  onClose: () => void;
  onImported: (count: number) => void;
  onCopyText: (text: string, label: string) => void;
}

export const CookieModal: React.FC<CookieModalProps> = ({
  open,
  profile,
  onClose,
  onImported,
  onCopyText,
}) => {
  const [tab, setTab] = useState<'import' | 'export'>('import');
  const [importText, setImportText] = useState('');
  const [exportFormat, setExportFormat] = useState<'json' | 'netscape'>('json');
  const [exportedText, setExportedText] = useState('');
  const [exportedCount, setExportedCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !profile) return;
    setError(null);
    setImportText('');
    setTab('import');
    void loadExport(profile.id, 'json');
  }, [open, profile]);

  const loadExport = async (profileId: string, fmt: 'json' | 'netscape') => {
    try {
      const res = await window.ghostApi.exportCookies(profileId, fmt);
      setExportedText(res.content);
      setExportedCount(res.count);
    } catch {
      setExportedText('');
      setExportedCount(0);
    }
  };

  const handleImport = async () => {
    if (!profile) return;
    setError(null);
    setBusy(true);
    try {
      const res = await window.ghostApi.importCookies(profile.id, importText);
      onImported(res.imported);
      await loadExport(profile.id, exportFormat);
      setImportText('');
      setTab('export');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadFile = () => {
    if (!profile || !exportedText) return;
    const blob = new Blob([exportedText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${profile.name.replace(/[^a-z0-9-_]+/gi, '_')}-cookies.${exportFormat === 'json' ? 'json' : 'txt'}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <ModalDialog
      open={open}
      title={profile ? `Cookies — ${profile.name}` : 'Cookies'}
      subtitle="Import or export session cookies in JSON (AdsPower / Cookie-Editor) or Netscape cookies.txt format."
      maxWidthClass="max-w-2xl"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            Close
          </button>
          {tab === 'import' ? (
            <button
              type="button"
              disabled={busy || !importText.trim()}
              onClick={handleImport}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {busy ? 'Importing...' : 'Import & Encrypt Cookies'}
            </button>
          ) : (
            <button
              type="button"
              disabled={!exportedText}
              onClick={handleDownloadFile}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download .{exportFormat === 'json' ? 'json' : 'txt'}
            </button>
          )}
        </>
      }
    >
      <div className="space-y-3 text-xs">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setTab('import')}
              className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                tab === 'import'
                  ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                  : 'text-slate-400 hover:bg-slate-800'
              }`}
            >
              Import Cookies
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('export');
                if (profile) void loadExport(profile.id, exportFormat);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                tab === 'export'
                  ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                  : 'text-slate-400 hover:bg-slate-800'
              }`}
            >
              <Cookie className="w-3.5 h-3.5" />
              Export ({exportedCount})
            </button>
          </div>

          {tab === 'export' && profile && (
            <div className="flex items-center gap-2">
              <select
                value={exportFormat}
                onChange={(e) => {
                  const fmt = e.target.value as 'json' | 'netscape';
                  setExportFormat(fmt);
                  void loadExport(profile.id, fmt);
                }}
                className="rounded bg-[#0b0e14] border border-slate-700 px-2 py-1 text-[11px] text-slate-200"
              >
                <option value="json">JSON Format</option>
                <option value="netscape">Netscape (.txt)</option>
              </select>
              <button
                type="button"
                disabled={!exportedText}
                onClick={() => onCopyText(exportedText, `${exportedCount} cookies`)}
                className="flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                <Copy className="w-3 h-3" /> Copy
              </button>
            </div>
          )}
        </div>

        {tab === 'import' ? (
          <div className="space-y-2">
            <label className="block text-slate-400">
              Paste JSON cookie array (e.g. from AdsPower / Cookie-Editor) or Netscape `cookies.txt` lines:
            </label>
            <textarea
              rows={10}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={`[{"name":"session_id","value":"abc123","domain":".example.com","path":"/","secure":true,"httpOnly":true}]`}
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-[11px] text-slate-100 focus:outline-none focus:border-indigo-500"
            />
            {error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-300">
                {error}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="text-slate-400">
              {exportedCount > 0
                ? `Showing ${exportedCount} stored/live cookie(s) in ${exportFormat.toUpperCase()} format.`
                : 'No saved cookies yet for this profile. Import cookies, run Cookie Robot, or close an active CDP session to snapshot cookies.'}
            </div>
            <textarea
              rows={10}
              readOnly
              value={exportedText}
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-800 px-3 py-2 font-mono text-[11px] text-emerald-200/90"
            />
          </div>
        )}
      </div>
    </ModalDialog>
  );
};
