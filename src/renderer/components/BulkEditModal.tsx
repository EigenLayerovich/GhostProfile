import React, { useEffect, useState } from 'react';
import { Dices, Sliders } from 'lucide-react';
import type { BulkEditInput, GroupRecord, ProxyRecord } from '@shared/types';
import { ModalDialog } from './ModalDialog';

interface BulkEditModalProps {
  open: boolean;
  profileIds: string[];
  groups: GroupRecord[];
  proxies: ProxyRecord[];
  onClose: () => void;
  onApply: (input: BulkEditInput) => Promise<void>;
}

export const BulkEditModal: React.FC<BulkEditModalProps> = ({
  open,
  profileIds,
  groups,
  proxies,
  onClose,
  onApply,
}) => {
  const [groupId, setGroupId] = useState<string>('__unchanged__');
  const [proxyStrategy, setProxyStrategy] = useState<NonNullable<BulkEditInput['proxyStrategy']>>('unchanged');
  const [specificProxyId, setSpecificProxyId] = useState<string>('');
  const [tagsMode, setTagsMode] = useState<'unchanged' | 'add' | 'replace'>('unchanged');
  const [tagsText, setTagsText] = useState('');
  const [startupUrl, setStartupUrl] = useState('');
  const [randomizeFingerprints, setRandomizeFingerprints] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setGroupId('__unchanged__');
    setProxyStrategy('unchanged');
    setSpecificProxyId(proxies[0]?.id ?? '');
    setTagsMode('unchanged');
    setTagsText('');
    setStartupUrl('');
    setRandomizeFingerprints(false);
  }, [open, proxies]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await onApply({
        profileIds,
        groupId: groupId === '__unchanged__' ? '__unchanged__' : groupId || null,
        proxyStrategy,
        specificProxyId: proxyStrategy === 'specific' ? specificProxyId || null : undefined,
        tagsMode,
        tags: tagsMode !== 'unchanged' ? tags : undefined,
        startupUrl: startupUrl.trim() || undefined,
        randomizeFingerprints,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      title={`Bulk Edit ${profileIds.length} Profile${profileIds.length > 1 ? 's' : ''}`}
      subtitle="Only fields you change will be updated; untouched fields stay unchanged."
      maxWidthClass="max-w-xl"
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
            type="submit"
            form="ghost-bulk-edit-form"
            disabled={saving}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" />
            {saving ? 'Applying...' : `Apply to ${profileIds.length} Profiles`}
          </button>
        </>
      }
    >
      <form id="ghost-bulk-edit-form" onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        <div>
          <label className="block text-slate-400 mb-1 font-medium">Move to Group</label>
          <select
            value={groupId}
            onChange={(e) => setGroupId(e.target.value)}
            className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
          >
            <option value="__unchanged__">— Keep Current Group —</option>
            <option value="">Remove from Group</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <label className="block text-slate-400 font-medium">Reassign Proxies</label>
          <select
            value={proxyStrategy}
            onChange={(e) => setProxyStrategy(e.target.value as NonNullable<BulkEditInput['proxyStrategy']>)}
            className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
          >
            <option value="unchanged">— Keep Current Proxies —</option>
            <option value="none">Clear Proxy (Direct Connection)</option>
            <option value="round_robin" disabled={proxies.length === 0}>
              Rotate Across All Proxies ({proxies.length})
            </option>
            <option value="round_robin_online" disabled={proxies.filter((p) => p.status === 'online').length === 0}>
              Rotate Across Online Proxies Only ({proxies.filter((p) => p.status === 'online').length})
            </option>
            <option value="unique_unused" disabled={proxies.length === 0}>
              Assign 1-to-1 Unused Proxies Only
            </option>
            <option value="specific" disabled={proxies.length === 0}>
              Assign Specific Proxy...
            </option>
          </select>

          {proxyStrategy === 'specific' && (
            <select
              value={specificProxyId}
              onChange={(e) => setSpecificProxyId(e.target.value)}
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700 px-3 py-2 text-slate-100 font-mono text-[11px]"
            >
              {proxies.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.protocol.toUpperCase()}] {p.host}:{p.port} {p.country ? `— ${p.country}` : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-slate-400 mb-1 font-medium">Tags Action</label>
            <select
              value={tagsMode}
              onChange={(e) => setTagsMode(e.target.value as 'unchanged' | 'add' | 'replace')}
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-2.5 py-2 text-slate-100"
            >
              <option value="unchanged">Keep</option>
              <option value="add">Add Tags</option>
              <option value="replace">Replace Tags</option>
            </select>
          </div>
          <div className="col-span-2">
            <label className="block text-slate-400 mb-1 font-medium">Tags (comma separated)</label>
            <input
              type="text"
              disabled={tagsMode === 'unchanged'}
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="tier1, warmed, agency"
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 disabled:opacity-40 px-3 py-2 text-slate-100"
            />
          </div>
        </div>

        <div>
          <label className="block text-slate-400 mb-1 font-medium">
            Startup URL (leave blank to keep current)
          </label>
          <input
            type="url"
            value={startupUrl}
            onChange={(e) => setStartupUrl(e.target.value)}
            placeholder="https://..."
            className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-[11px] text-slate-100"
          />
        </div>

        <label className="flex items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-amber-200 cursor-pointer">
          <input
            type="checkbox"
            checked={randomizeFingerprints}
            onChange={(e) => setRandomizeFingerprints(e.target.checked)}
          />
          <Dices className="w-4 h-4 shrink-0" />
          <span>Regenerate fresh unique hardware/Canvas/WebGL/Audio seeds for all selected profiles</span>
        </label>
      </form>
    </ModalDialog>
  );
};
