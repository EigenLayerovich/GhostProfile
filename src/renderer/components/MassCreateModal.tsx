import React, { useEffect, useState } from 'react';
import { CheckCircle2, Globe, ShieldCheck, Sparkles } from 'lucide-react';
import type {
  GroupRecord,
  MassCreateInput,
  MassCreateOsStrategy,
  MassCreateProxyStrategy,
  ProxyRecord,
  WebRTCMode,
} from '@shared/types';
import { ModalDialog } from './ModalDialog';

interface MassCreateModalProps {
  open: boolean;
  groups: GroupRecord[];
  proxies: ProxyRecord[];
  existingProfileCount: number;
  defaultStartupUrl: string;
  onClose: () => void;
  onMassCreate: (input: MassCreateInput) => Promise<void>;
}

const PRESET_COUNTS = [10, 25, 50, 100, 200, 500];

export const MassCreateModal: React.FC<MassCreateModalProps> = ({
  open,
  groups,
  proxies,
  existingProfileCount,
  defaultStartupUrl,
  onClose,
  onMassCreate,
}) => {
  const [count, setCount] = useState<number>(100);
  const [namePrefix, setNamePrefix] = useState('Account');
  const [startIndex, setStartIndex] = useState<number>(1);
  const [groupId, setGroupId] = useState<string>('');
  const [tagsText, setTagsText] = useState('auto');
  const [osStrategy, setOsStrategy] = useState<MassCreateOsStrategy>('mixed_win_mac');
  const [webrtcMode, setWebrtcMode] = useState<WebRTCMode>('Disabled');
  const [proxyStrategy, setProxyStrategy] = useState<MassCreateProxyStrategy>('none');
  const [autoMatchProxyGeo, setAutoMatchProxyGeo] = useState(true);
  const [startupUrl, setStartupUrl] = useState(defaultStartupUrl);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStartIndex(existingProfileCount + 1);
    setGroupId(groups[0]?.id ?? '');
    setStartupUrl(defaultStartupUrl);
    setProxyStrategy(proxies.length > 0 ? 'round_robin' : 'none');
  }, [open, existingProfileCount, groups, proxies.length, defaultStartupUrl]);

  const safeCount = Math.min(1000, Math.max(1, Number(count) || 1));
  const safeStart = Math.max(1, Number(startIndex) || 1);
  const pad = Math.max(3, String(safeStart + safeCount - 1).length);
  const previewFirst = `${(namePrefix || 'Account').trim()} ${String(safeStart).padStart(pad, '0')}`;
  const previewLast = `${(namePrefix || 'Account').trim()} ${String(safeStart + safeCount - 1).padStart(pad, '0')}`;

  const onlineProxyCount = proxies.filter((p) => p.status === 'online').length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      await onMassCreate({
        count: safeCount,
        namePrefix: namePrefix.trim() || 'Account',
        startIndex: safeStart,
        groupId: groupId || null,
        tags,
        osStrategy,
        webrtcMode,
        proxyStrategy,
        autoMatchProxyGeo,
        startupUrl: startupUrl.trim() || defaultStartupUrl,
      });
      onClose();
    } finally {
      setCreating(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      title="Mass Create Profiles (1-Click Generator)"
      subtitle="Generate 10 to 1,000 isolated browser profiles with unique, leak-proof fingerprints in one click."
      maxWidthClass="max-w-2xl"
      onClose={onClose}
      footer={
        <>
          <div className="mr-auto text-[11px] text-slate-400">
            Preview: <span className="font-mono text-indigo-300">{previewFirst}</span>
            {safeCount > 1 && (
              <>
                {' '}→ <span className="font-mono text-indigo-300">{previewLast}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="ghost-mass-create-form"
            disabled={creating}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-1.5 text-xs font-semibold text-white shadow-sm shadow-indigo-900/40 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {creating
              ? `Generating ${safeCount}...`
              : `Create ${safeCount} Unique Profile${safeCount > 1 ? 's' : ''}`}
          </button>
        </>
      }
    >
      <form id="ghost-mass-create-form" onSubmit={handleSubmit} className="space-y-4 text-xs">
        {/* Quantity Selector */}
        <div className="rounded-xl border border-indigo-500/25 bg-indigo-950/20 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <label htmlFor="mass-count-input" className="font-semibold text-slate-100">
              How many profiles do you want to create?
            </label>
            <span className="text-[11px] text-indigo-300 font-mono">1 – 1,000 profiles</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {PRESET_COUNTS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setCount(n)}
                className={`px-3 py-1.5 rounded-lg font-mono font-semibold transition-colors cursor-pointer ${
                  count === n
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-[#0b0e14] border border-slate-700 text-slate-300 hover:border-indigo-500/50 hover:text-white'
                }`}
              >
                {n}
              </button>
            ))}

            <div className="flex items-center gap-1.5 ml-auto">
              <span className="text-slate-400">Custom:</span>
              <input
                id="mass-count-input"
                type="number"
                min={1}
                max={1000}
                autoFocus
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-24 rounded-lg bg-[#0b0e14] border border-slate-700 px-2.5 py-1.5 font-mono text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Naming & Group */}
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-slate-400 mb-1 font-medium">Name Prefix</label>
            <input
              type="text"
              value={namePrefix}
              onChange={(e) => setNamePrefix(e.target.value)}
              placeholder="Account"
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1 font-medium">Start Numbering At</label>
            <input
              type="number"
              min={1}
              value={startIndex}
              onChange={(e) => setStartIndex(Number(e.target.value))}
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1 font-medium">Group</label>
            <select
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
            >
              <option value="">No Group</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Anti-Leak Privacy Shield (Plain English for non-experts) */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 font-semibold text-slate-200">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Anti-Leak & WebRTC Protection
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setWebrtcMode('Disabled')}
              className={`text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                webrtcMode === 'Disabled'
                  ? 'border-emerald-500/60 bg-emerald-500/10'
                  : 'border-slate-800 bg-[#0d111a] hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between font-semibold text-slate-100">
                <span>Maximum Anti-Leak (Recommended)</span>
                {webrtcMode === 'Disabled' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                Completely blocks WebRTC so your real IP can never leak. Each profile gets unique random Canvas, WebGL GPU, Audio, CPU, RAM & Fonts.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setWebrtcMode('Altered')}
              className={`text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                webrtcMode === 'Altered'
                  ? 'border-indigo-500/60 bg-indigo-500/10'
                  : 'border-slate-800 bg-[#0d111a] hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between font-semibold text-slate-100">
                <span>Proxy-Masked WebRTC</span>
                {webrtcMode === 'Altered' && (
                  <CheckCircle2 className="w-4 h-4 text-indigo-400 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                Strips your local network IP and substitutes your proxy&apos;s public IP. Pick this only if a target site requires WebRTC calls/video.
              </p>
            </button>
          </div>
        </div>

        {/* OS Mix & Tags */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-400 mb-1 font-medium">Operating System Mix</label>
            <select
              value={osStrategy}
              onChange={(e) => setOsStrategy(e.target.value as MassCreateOsStrategy)}
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
            >
              <option value="mixed_win_mac">Realistic Mix (Windows + macOS — Recommended)</option>
              <option value="Windows">Windows Only (NVIDIA / Intel / AMD)</option>
              <option value="macOS">macOS Only (Apple M1–M4)</option>
              <option value="Linux">Linux Only (Mesa / AMD / NVIDIA)</option>
              <option value="Android">Android Mobile Only (Galaxy / Pixel)</option>
              <option value="iOS">iOS Mobile Only (iPhone)</option>
              <option value="mobile_all">Mobile Mix (Android + iOS)</option>
              <option value="all">All Desktop OS (Windows + macOS + Linux)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">Tags (comma-separated)</label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="batch1, warmed"
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
            />
          </div>
        </div>

        {/* Proxy Auto-Assignment */}
        <div className="rounded-xl border border-slate-800 bg-[#0d111a] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-semibold text-slate-200">
              <Globe className="w-3.5 h-3.5 text-indigo-400" />
              Auto-Assign Proxies
            </span>
            <span className="text-[11px] text-slate-400">
              {proxies.length} saved ({onlineProxyCount} verified online)
            </span>
          </div>

          <select
            value={proxyStrategy}
            onChange={(e) => setProxyStrategy(e.target.value as MassCreateProxyStrategy)}
            className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
          >
            <option value="none">No Proxy (Direct — you can assign proxies later)</option>
            <option value="round_robin" disabled={proxies.length === 0}>
              Rotate Across All Saved Proxies ({proxies.length})
            </option>
            <option value="round_robin_online" disabled={onlineProxyCount === 0}>
              Rotate Across Verified Online Proxies Only ({onlineProxyCount})
            </option>
            <option value="unique_unused" disabled={proxies.length === 0}>
              1-to-1 Unused Proxies Only (no proxy shared between profiles)
            </option>
          </select>

          <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoMatchProxyGeo}
              onChange={(e) => setAutoMatchProxyGeo(e.target.checked)}
            />
            <span>Automatically match each profile&apos;s Timezone & Geolocation to its assigned proxy</span>
          </label>
        </div>

        <div>
          <label className="block text-slate-400 mb-1 font-medium">Startup URL</label>
          <input
            type="url"
            value={startupUrl}
            onChange={(e) => setStartupUrl(e.target.value)}
            placeholder="https://browserleaks.com/webrtc"
            className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-[11px] text-slate-100"
          />
        </div>
      </form>
    </ModalDialog>
  );
};
