import React, { useEffect, useState } from 'react';
import { Activity, CheckCircle2, XCircle } from 'lucide-react';
import type { ProxyCheckResult, ProxyInput, ProxyProtocol, ProxyRecord } from '@shared/types';
import { ModalDialog } from './ModalDialog';

interface ProxyModalProps {
  open: boolean;
  editingProxy: ProxyRecord | null;
  onClose: () => void;
  onSaveSingle: (input: ProxyInput, editingId?: string) => Promise<void>;
  onBulkImport: (rawLines: string, defaultProtocol: ProxyProtocol) => Promise<void>;
}

export const ProxyModal: React.FC<ProxyModalProps> = ({
  open,
  editingProxy,
  onClose,
  onSaveSingle,
  onBulkImport,
}) => {
  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [name, setName] = useState('');
  const [protocol, setProtocol] = useState<ProxyProtocol>('http');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('8080');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rotationUrl, setRotationUrl] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [quickPaste, setQuickPaste] = useState('');
  const [bulkLines, setBulkLines] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ProxyCheckResult | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTestResult(null);
    setQuickPaste('');
    if (editingProxy) {
      setMode('single');
      setName(editingProxy.name);
      setProtocol(editingProxy.protocol);
      setHost(editingProxy.host);
      setPort(String(editingProxy.port));
      setUsername(editingProxy.username);
      setPassword(editingProxy.password);
      setRotationUrl(editingProxy.rotationUrl || '');
      setExpiresAt(editingProxy.expiresAt ? editingProxy.expiresAt.slice(0, 10) : '');
    } else {
      setMode('single');
      setName('');
      setProtocol('http');
      setHost('');
      setPort('8080');
      setUsername('');
      setPassword('');
      setRotationUrl('');
      setExpiresAt('');
      setBulkLines('');
    }
  }, [open, editingProxy]);

  const applyQuickPaste = (raw: string) => {
    setQuickPaste(raw);
    const trimmed = raw.trim();
    if (!trimmed) return;

    if (/^(https?|socks5):\/\//i.test(trimmed)) {
      try {
        const u = new URL(trimmed);
        setProtocol(u.protocol.replace(':', '').toLowerCase() as ProxyProtocol);
        setHost(u.hostname);
        setPort(u.port || '8080');
        setUsername(decodeURIComponent(u.username || ''));
        setPassword(decodeURIComponent(u.password || ''));
      } catch {}
      return;
    }

    const parts = trimmed.split(':');
    if (parts.length >= 2) {
      setHost(parts[0].trim());
      setPort(parts[1].trim());
      if (parts.length >= 3) setUsername(parts[2].trim());
      if (parts.length >= 4) setPassword(parts.slice(3).join(':').trim());
    }
  };

  const handleTest = async () => {
    if (!host.trim() || !port.trim()) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await window.ghostApi.checkProxyDirect({
        protocol,
        host: host.trim(),
        port: Number(port),
        username: username.trim(),
        password: password.trim(),
      });
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        latencyMs: null,
        externalIp: null,
        country: null,
        countryCode: null,
        city: null,
        timezone: null,
        latitude: null,
        longitude: null,
        error: (err as Error).message,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (mode === 'bulk' && !editingProxy) {
        await onBulkImport(bulkLines, protocol);
      } else {
        await onSaveSingle(
          {
            name: name.trim() || `${protocol.toUpperCase()} ${host.trim()}:${port.trim()}`,
            protocol,
            host: host.trim(),
            port: Number(port),
            username: username.trim(),
            password: password.trim(),
            rotationUrl: rotationUrl.trim(),
            expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59Z`).toISOString() : null,
          },
          editingProxy?.id
        );
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      title={editingProxy ? `Edit Proxy — ${editingProxy.name}` : 'Add Proxy Configuration'}
      subtitle="Supports HTTP, HTTPS, and SOCKS5 with credentials via local proxy-chain bridge."
      maxWidthClass="max-w-xl"
      onClose={onClose}
      footer={
        <>
          {mode === 'single' && (
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || !host.trim()}
              className="mr-auto flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20 disabled:opacity-40 cursor-pointer"
            >
              <Activity className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
              {testing ? 'Checking...' : 'Check Proxy'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="ghost-proxy-form"
            disabled={saving}
            className="rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            {saving ? 'Saving...' : mode === 'bulk' ? 'Import Proxies' : 'Save Proxy'}
          </button>
        </>
      }
    >
      {!editingProxy && (
        <div className="flex gap-1.5 mb-4">
          <button
            type="button"
            onClick={() => setMode('single')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              mode === 'single'
                ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                : 'text-slate-400 hover:bg-slate-800/60'
            }`}
          >
            Single Proxy
          </button>
          <button
            type="button"
            onClick={() => setMode('bulk')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              mode === 'bulk'
                ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                : 'text-slate-400 hover:bg-slate-800/60'
            }`}
          >
            Bulk Paste (host:port:user:pass)
          </button>
        </div>
      )}

      <form id="ghost-proxy-form" onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        {mode === 'single' ? (
          <>
            {!editingProxy && (
              <div>
                <label className="block text-slate-400 mb-1 font-medium">
                  Quick Parse (`host:port:user:pass` or `socks5://user:pass@host:port`)
                </label>
                <input
                  type="text"
                  value={quickPaste}
                  onChange={(e) => applyQuickPaste(e.target.value)}
                  placeholder="Paste full proxy string to auto-fill fields..."
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-[11px] text-indigo-300 focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Protocol</label>
                <select
                  value={protocol}
                  onChange={(e) => setProtocol(e.target.value as ProxyProtocol)}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
                >
                  <option value="http">HTTP</option>
                  <option value="https">HTTPS</option>
                  <option value="socks5">SOCKS5</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-slate-400 mb-1 font-medium">Display Label</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. US Residential NYC #1"
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-slate-400 mb-1 font-medium">Host / IP</label>
                <input
                  type="text"
                  required
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  placeholder="198.51.100.14"
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Port</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={65535}
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Username (optional)</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Password (optional)</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-slate-400 mb-1 font-medium">
                  IP Rotation URL (optional — for 4G/5G mobile proxies)
                </label>
                <input
                  type="url"
                  value={rotationUrl}
                  onChange={(e) => setRotationUrl(e.target.value)}
                  placeholder="https://provider.com/api/changeip?key=..."
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-[11px] text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Expires On (optional)</label>
                <input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
                />
              </div>
            </div>

            {testResult && (
              <div
                className={`rounded-lg border p-3 ${
                  testResult.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                }`}
              >
                {testResult.ok ? (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      Connected ({testResult.latencyMs}ms) — IP: {testResult.externalIp}
                    </div>
                    <div className="text-[11px] text-emerald-300/90">
                      Location: {testResult.city ? `${testResult.city}, ` : ''}
                      {testResult.country || 'Unknown'} · Timezone: {testResult.timezone || 'N/A'} ·
                      Geo: {testResult.latitude?.toFixed(3)}, {testResult.longitude?.toFixed(3)}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>Proxy check failed: {testResult.error}</span>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Default Protocol (when omitted)</label>
              <select
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as ProxyProtocol)}
                className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
              >
                <option value="http">HTTP</option>
                <option value="https">HTTPS</option>
                <option value="socks5">SOCKS5</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">
                Proxies (one per line: `host:port:user:pass` or `socks5://user:pass@host:port`)
              </label>
              <textarea
                rows={7}
                required
                value={bulkLines}
                onChange={(e) => setBulkLines(e.target.value)}
                placeholder={`198.51.100.10:8080:user1:pass1\nsocks5://user2:pass2@203.0.113.42:1080`}
                className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-[11px] text-slate-100"
              />
            </div>
          </>
        )}
      </form>
    </ModalDialog>
  );
};
