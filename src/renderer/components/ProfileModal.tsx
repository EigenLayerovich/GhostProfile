import React, { useEffect, useState } from 'react';
import {
  Cpu,
  Dices,
  Globe,
  MapPin,
  RefreshCw,
  Shield,
  Sliders,
} from 'lucide-react';
import type {
  FingerprintConfig,
  GroupRecord,
  OSPlatform,
  ProfileInput,
  ProfileRecord,
  ProxyRecord,
  WebRTCMode,
} from '@shared/types';
import {
  COMMON_RESOLUTIONS,
  COMMON_TIMEZONES,
  generateCoherentFingerprint,
  getDefaultFontsForOs,
  getPresetHardwareForOs,
} from '@shared/fingerprint-presets';
import { ModalDialog } from './ModalDialog';

interface ProfileModalProps {
  open: boolean;
  editingProfile: ProfileRecord | null;
  groups: GroupRecord[];
  proxies: ProxyRecord[];
  defaultStartupUrl: string;
  onClose: () => void;
  onSave: (input: ProfileInput, editingId?: string) => Promise<void>;
}

type ModalTab = 'general' | 'fingerprint' | 'network';

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  editingProfile,
  groups,
  proxies,
  defaultStartupUrl,
  onClose,
  onSave,
}) => {
  const [tab, setTab] = useState<ModalTab>('general');
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [groupId, setGroupId] = useState<string>('');
  const [tagsText, setTagsText] = useState('');
  const [notes, setNotes] = useState('');
  const [proxyId, setProxyId] = useState<string>('');
  const [autoMatchProxyGeo, setAutoMatchProxyGeo] = useState(true);
  const [startupUrl, setStartupUrl] = useState(defaultStartupUrl);
  const [bookmarksText, setBookmarksText] = useState('');
  const [fp, setFp] = useState<FingerprintConfig>(() => generateCoherentFingerprint('Windows'));

  useEffect(() => {
    if (!open) return;
    setTab('general');
    if (editingProfile) {
      setName(editingProfile.name);
      setGroupId(editingProfile.groupId ?? '');
      setTagsText(editingProfile.tags.join(', '));
      setNotes(editingProfile.notes);
      setProxyId(editingProfile.proxyId ?? '');
      setAutoMatchProxyGeo(editingProfile.autoMatchProxyGeo);
      setStartupUrl(editingProfile.startupUrl);
      setBookmarksText(
        (editingProfile.bookmarks || []).map((b) => `${b.name} | ${b.url}`).join('\n')
      );
      setFp({ ...editingProfile.fingerprint });
    } else {
      setName(`Profile ${Math.floor(1000 + Math.random() * 9000)}`);
      setGroupId(groups[0]?.id ?? '');
      setTagsText('');
      setNotes('');
      setProxyId('');
      setAutoMatchProxyGeo(true);
      setStartupUrl(defaultStartupUrl);
      setBookmarksText('');
      setFp(generateCoherentFingerprint());
    }
  }, [open, editingProfile, groups, defaultStartupUrl]);

  const handleRandomize = (targetOs?: OSPlatform) => {
    const generated = generateCoherentFingerprint(targetOs);
    setFp(generated);
  };

  const handleOsChange = (nextOs: OSPlatform) => {
    // Regenerate coherent hardware/UA/fonts matching the newly chosen OS while preserving timezone/locale
    const coherent = generateCoherentFingerprint(nextOs);
    setFp((prev) => ({
      ...coherent,
      timezone: prev.timezone,
      locale: prev.locale,
      languages: prev.languages,
      webrtcMode: prev.webrtcMode,
      geolocationLat: prev.geolocationLat,
      geolocationLon: prev.geolocationLon,
    }));
  };

  const handleSyncFromSelectedProxy = () => {
    const proxy = proxies.find((p) => p.id === proxyId);
    if (!proxy) return;
    setFp((prev) => ({
      ...prev,
      timezone: proxy.timezone || prev.timezone,
      geolocationLat: proxy.latitude ?? prev.geolocationLat,
      geolocationLon: proxy.longitude ?? prev.geolocationLon,
      webrtcPublicIp: proxy.externalIp ?? prev.webrtcPublicIp,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const bookmarks = bookmarksText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [left, right] = line.includes('|') ? line.split('|') : ['', line];
          const url = (right || left).trim();
          const label = right ? left.trim() : url;
          return { name: label || url, url };
        })
        .filter((b) => /^https?:\/\//i.test(b.url));
      await onSave(
        {
          name: name.trim() || 'Untitled Profile',
          groupId: groupId || null,
          tags,
          notes,
          proxyId: proxyId || null,
          autoMatchProxyGeo,
          startupUrl: startupUrl.trim() || defaultStartupUrl,
          bookmarks,
          fingerprint: fp,
        },
        editingProfile?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const selectedProxy = proxies.find((p) => p.id === proxyId);
  const hwOptions = getPresetHardwareForOs(fp.os);

  return (
    <ModalDialog
      open={open}
      title={editingProfile ? `Edit Profile — ${editingProfile.name}` : 'Create Browser Profile'}
      subtitle="Configure deterministic OS, hardware, WebGL/Canvas noise seeds, and proxy isolation."
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={() => handleRandomize(fp.os)}
            className="mr-auto flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20 transition-colors cursor-pointer"
          >
            <Dices className="w-3.5 h-3.5" />
            Randomize ({fp.os})
          </button>
          <button
            type="button"
            onClick={() => handleRandomize(undefined)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            One-Click Randomize (Any OS)
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="ghost-profile-form"
            disabled={saving}
            className="rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            {saving ? 'Saving...' : editingProfile ? 'Save Changes' : 'Create Profile'}
          </button>
        </>
      }
    >
      {/* Modal Tab Bar */}
      <div className="flex items-center gap-1 mb-4 border-b border-slate-800 pb-2">
        {[
          { id: 'general' as ModalTab, label: 'General & Proxy', icon: <Sliders className="w-3.5 h-3.5" /> },
          { id: 'fingerprint' as ModalTab, label: 'OS & Hardware', icon: <Cpu className="w-3.5 h-3.5" /> },
          { id: 'network' as ModalTab, label: 'WebRTC, Geo & Fonts', icon: <Shield className="w-3.5 h-3.5" /> },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              tab === item.id
                ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      <form id="ghost-profile-form" onSubmit={handleSubmit} className="space-y-4 text-xs">
        {tab === 'general' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Profile Name</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. US AdAccount #01"
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Group</label>
                <select
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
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

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Tags (comma-separated)</label>
                <input
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="facebook, tier1, warmed"
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Startup URL</label>
                <input
                  type="url"
                  value={startupUrl}
                  onChange={(e) => setStartupUrl(e.target.value)}
                  placeholder="https://browserleaks.com/javascript"
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Proxy assignment */}
            <div className="rounded-lg border border-slate-800 bg-[#0d111a] p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <Globe className="w-3.5 h-3.5 text-indigo-400" />
                  Proxy Configuration
                </span>
                {selectedProxy?.timezone && (
                  <button
                    type="button"
                    onClick={handleSyncFromSelectedProxy}
                    className="flex items-center gap-1 text-[11px] text-indigo-300 hover:text-indigo-200 cursor-pointer"
                  >
                    <MapPin className="w-3 h-3" />
                    Apply Proxy Geo/TZ ({selectedProxy.timezone})
                  </button>
                )}
              </div>

              <select
                value={proxyId}
                onChange={(e) => setProxyId(e.target.value)}
                className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="">Direct Connection (No Proxy)</option>
                {proxies.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.protocol.toUpperCase()}] {p.host}:{p.port}
                    {p.country ? ` — ${p.city ? `${p.city}, ` : ''}${p.country}` : ''}
                    {p.status === 'online' ? ` (${p.latencyMs}ms)` : ''}
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoMatchProxyGeo}
                  onChange={(e) => setAutoMatchProxyGeo(e.target.checked)}
                />
                <span>Auto-match Timezone, Geolocation & WebRTC Public IP from assigned proxy on launch</span>
              </label>
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Account credentials hint, warm-up status, or operational notes..."
                className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">
                Starter Bookmarks Bar (optional, one per line: `Title | https://url.com`)
              </label>
              <textarea
                rows={2}
                value={bookmarksText}
                onChange={(e) => setBookmarksText(e.target.value)}
                placeholder="Ads Manager | https://adsmanager.facebook.com"
                className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-[11px] text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Coherent Fingerprint Quick Summary */}
            <div className="rounded-lg border border-indigo-500/20 bg-indigo-950/20 p-3 grid grid-cols-3 gap-2 text-[11px]">
              <div>
                <div className="text-slate-400">OS & Platform</div>
                <div className="font-mono text-slate-200">{fp.os} ({fp.platform})</div>
              </div>
              <div>
                <div className="text-slate-400">Screen / Hardware</div>
                <div className="font-mono text-slate-200">
                  {fp.screenWidth}×{fp.screenHeight} · {fp.hardwareConcurrency}c / {fp.deviceMemory}GB
                </div>
              </div>
              <div>
                <div className="text-slate-400">Canvas / WebGL Seed</div>
                <div className="font-mono text-indigo-300">#{fp.canvasSeed} / #{fp.webglSeed}</div>
              </div>
            </div>
          </div>
        )}

        {tab === 'fingerprint' && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Operating System</label>
                <select
                  value={fp.os}
                  onChange={(e) => handleOsChange(e.target.value as OSPlatform)}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="Windows">Windows</option>
                  <option value="macOS">macOS</option>
                  <option value="Linux">Linux</option>
                  <option value="Android">Android (Mobile)</option>
                  <option value="iOS">iOS / iPhone (Mobile)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Navigator Platform</label>
                <input
                  type="text"
                  value={fp.platform}
                  onChange={(e) => setFp({ ...fp, platform: e.target.value })}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Screen Resolution</label>
                <select
                  value={`${fp.screenWidth}x${fp.screenHeight}`}
                  onChange={(e) => {
                    const [w, h] = e.target.value.split('x').map(Number);
                    setFp({ ...fp, screenWidth: w, screenHeight: h });
                  }}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                >
                  {COMMON_RESOLUTIONS.map(([w, h]) => (
                    <option key={`${w}x${h}`} value={`${w}x${h}`}>
                      {w} × {h}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">User-Agent</label>
              <input
                type="text"
                value={fp.userAgent}
                onChange={(e) => setFp({ ...fp, userAgent: e.target.value })}
                className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-[11px] text-slate-100"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">CPU Cores (hardwareConcurrency)</label>
                <select
                  value={fp.hardwareConcurrency}
                  onChange={(e) => setFp({ ...fp, hardwareConcurrency: Number(e.target.value) })}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                >
                  {[2, 4, 6, 8, 10, 12, 14, 16, 20, 24].map((c) => (
                    <option key={c} value={c}>{c} Cores</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Device Memory (GB)</label>
                <select
                  value={fp.deviceMemory}
                  onChange={(e) => setFp({ ...fp, deviceMemory: Number(e.target.value) })}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                >
                  {[4, 8, 16, 24, 32].map((m) => (
                    <option key={m} value={m}>{m} GB</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Device Pixel Ratio</label>
                <select
                  value={fp.devicePixelRatio}
                  onChange={(e) => setFp({ ...fp, devicePixelRatio: Number(e.target.value) })}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                >
                  {[1, 1.25, 1.5, 2].map((d) => (
                    <option key={d} value={d}>{d}x</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#0d111a] p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">WebGL Identity (Coherent with {fp.os})</span>
                <select
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    if (!Number.isNaN(idx) && hwOptions[idx]) {
                      setFp({
                        ...fp,
                        webglVendor: hwOptions[idx].vendor,
                        webglRenderer: hwOptions[idx].renderer,
                      });
                    }
                  }}
                  defaultValue=""
                  className="rounded bg-[#0b0e14] border border-slate-700 px-2 py-1 text-[11px] text-indigo-300"
                >
                  <option value="" disabled>Load {fp.os} GPU Preset...</option>
                  {hwOptions.map((h, i) => (
                    <option key={h.renderer} value={i}>{h.renderer.slice(0, 56)}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">WebGL Vendor</label>
                  <input
                    type="text"
                    value={fp.webglVendor}
                    onChange={(e) => setFp({ ...fp, webglVendor: e.target.value })}
                    className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-2.5 py-1.5 font-mono text-[11px] text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">WebGL Renderer</label>
                  <input
                    type="text"
                    value={fp.webglRenderer}
                    onChange={(e) => setFp({ ...fp, webglRenderer: e.target.value })}
                    className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-2.5 py-1.5 font-mono text-[11px] text-slate-100"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Canvas Noise Seed</label>
                <input
                  type="number"
                  value={fp.canvasSeed}
                  onChange={(e) => setFp({ ...fp, canvasSeed: Number(e.target.value) || 1 })}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-1.5 font-mono text-indigo-300"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">WebGL Noise Seed</label>
                <input
                  type="number"
                  value={fp.webglSeed}
                  onChange={(e) => setFp({ ...fp, webglSeed: Number(e.target.value) || 1 })}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-1.5 font-mono text-indigo-300"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">AudioContext Seed</label>
                <input
                  type="number"
                  value={fp.audioSeed}
                  onChange={(e) => setFp({ ...fp, audioSeed: Number(e.target.value) || 1 })}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-1.5 font-mono text-indigo-300"
                />
              </div>
            </div>
          </div>
        )}

        {tab === 'network' && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Timezone (Intl + ICU)</label>
                <select
                  value={fp.timezone}
                  onChange={(e) => setFp({ ...fp, timezone: e.target.value })}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
                >
                  {!COMMON_TIMEZONES.includes(fp.timezone) && (
                    <option value={fp.timezone}>{fp.timezone}</option>
                  )}
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>{tz}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Primary Locale</label>
                <input
                  type="text"
                  value={fp.locale}
                  onChange={(e) =>
                    setFp({
                      ...fp,
                      locale: e.target.value,
                      languages: [e.target.value, e.target.value.split('-')[0]].filter(
                        (v, i, arr) => v && arr.indexOf(v) === i
                      ),
                    })
                  }
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">WebRTC Protection Mode</label>
                <select
                  value={fp.webrtcMode}
                  onChange={(e) => setFp({ ...fp, webrtcMode: e.target.value as WebRTCMode })}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
                >
                  <option value="Altered">Altered (Mask Local IP)</option>
                  <option value="Disabled">Disabled (Block WebRTC)</option>
                  <option value="Real">Real (Pass-through)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Geolocation Latitude</label>
                <input
                  type="number"
                  step="0.0001"
                  value={fp.geolocationLat ?? ''}
                  onChange={(e) =>
                    setFp({ ...fp, geolocationLat: e.target.value ? Number(e.target.value) : null })
                  }
                  placeholder="40.7128"
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Geolocation Longitude</label>
                <input
                  type="number"
                  step="0.0001"
                  value={fp.geolocationLon ?? ''}
                  onChange={(e) =>
                    setFp({ ...fp, geolocationLon: e.target.value ? Number(e.target.value) : null })
                  }
                  placeholder="-74.0060"
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">WebRTC Public IP (Altered)</label>
                <input
                  type="text"
                  value={fp.webrtcPublicIp ?? ''}
                  onChange={(e) => setFp({ ...fp, webrtcPublicIp: e.target.value || null })}
                  placeholder="Auto from proxy"
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-slate-400 font-medium">
                  Allowed Font List ({fp.fonts.length} fonts — comma separated)
                </label>
                <button
                  type="button"
                  onClick={() => setFp({ ...fp, fonts: getDefaultFontsForOs(fp.os) })}
                  className="text-[11px] text-indigo-300 hover:text-indigo-200 cursor-pointer"
                >
                  Reset to {fp.os} Defaults
                </button>
              </div>
              <textarea
                rows={4}
                value={fp.fonts.join(', ')}
                onChange={(e) =>
                  setFp({
                    ...fp,
                    fonts: e.target.value
                      .split(',')
                      .map((f) => f.trim())
                      .filter(Boolean),
                  })
                }
                className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-[11px] text-slate-200"
              />
            </div>
          </div>
        )}
      </form>
    </ModalDialog>
  );
};
