import React, { useState } from 'react';
import { Upload } from 'lucide-react';
import type { GroupRecord, OSPlatform, ProfileInput } from '@shared/types';
import { generateCoherentFingerprint } from '@shared/fingerprint-presets';
import { ModalDialog } from './ModalDialog';

interface BulkImportModalProps {
  open: boolean;
  groups: GroupRecord[];
  onClose: () => void;
  onImport: (items: ProfileInput[]) => Promise<void>;
}

export const BulkImportModal: React.FC<BulkImportModalProps> = ({
  open,
  groups,
  onClose,
  onImport,
}) => {
  const [rawText, setRawText] = useState(
    `AdAccount US-01, Windows, https://browserleaks.com/javascript\nAdAccount EU-02, macOS, https://browserleaks.com/webgl\nQA Runner LN-03, Linux, https://browserleaks.com/canvas`
  );
  const [groupId, setGroupId] = useState<string>(groups[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const handleImport = async () => {
    setError(null);
    const trimmed = rawText.trim();
    if (!trimmed) {
      setError('Paste CSV lines or a JSON array of profiles.');
      return;
    }

    try {
      let items: ProfileInput[] = [];

      if (trimmed.startsWith('[')) {
        const parsed = JSON.parse(trimmed) as Array<Partial<ProfileInput> & { os?: OSPlatform }>;
        items = parsed.map((row, idx) => ({
          name: row.name || `Imported Profile #${idx + 1}`,
          groupId: row.groupId ?? (groupId || null),
          tags: row.tags ?? ['imported'],
          notes: row.notes ?? '',
          proxyId: row.proxyId ?? null,
          autoMatchProxyGeo: row.autoMatchProxyGeo ?? true,
          startupUrl: row.startupUrl || 'https://browserleaks.com/javascript',
          fingerprint: row.fingerprint ?? generateCoherentFingerprint(row.os),
        }));
      } else {
        const lines = trimmed.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
        items = lines.map((line, idx) => {
          const [nameRaw, osRaw, urlRaw, notesRaw] = line.split(',').map((s) => s.trim());
          const normalizedOs: OSPlatform | undefined =
            osRaw?.toLowerCase() === 'macos' || osRaw?.toLowerCase() === 'mac'
              ? 'macOS'
              : osRaw?.toLowerCase() === 'linux'
                ? 'Linux'
                : osRaw?.toLowerCase() === 'windows' || osRaw?.toLowerCase() === 'win'
                  ? 'Windows'
                  : undefined;

          return {
            name: nameRaw || `Bulk Profile #${idx + 1}`,
            groupId: groupId || null,
            tags: ['bulk'],
            notes: notesRaw || '',
            autoMatchProxyGeo: true,
            startupUrl: urlRaw || 'https://browserleaks.com/javascript',
            fingerprint: generateCoherentFingerprint(normalizedOs),
          };
        });
      }

      if (items.length === 0) {
        setError('No valid profile rows found.');
        return;
      }

      setImporting(true);
      await onImport(items);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      title="Bulk Import Profiles"
      subtitle="Import CSV lines (Name, OS, StartupUrl, Notes) or a JSON array. Coherent fingerprints are generated automatically."
      maxWidthClass="max-w-2xl"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={importing}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {importing ? 'Importing...' : 'Import Profiles'}
          </button>
        </>
      }
    >
      <div className="space-y-3 text-xs">
        <div>
          <label className="block text-slate-400 mb-1 font-medium">Assign Imported Profiles to Group</label>
          <select
            value={groupId}
            onChange={(e) => setGroupId(e.target.value)}
            className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
          >
            <option value="">No Group</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-slate-400 mb-1 font-medium">
            CSV Lines (`Name, Windows|macOS|Linux, StartupURL, Notes`) or JSON Array
          </label>
          <textarea
            rows={8}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-[11px] text-slate-100 focus:outline-none focus:border-indigo-500"
          />
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-300">
            {error}
          </div>
        )}
      </div>
    </ModalDialog>
  );
};
