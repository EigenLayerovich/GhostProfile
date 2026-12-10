import React, { useState } from 'react';
import {
  Activity,
  Edit3,
  Globe,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { ProxyRecord } from '@shared/types';
import { ProxyStatusBadge } from '../components/StatusBadge';

interface ProxiesPageProps {
  proxies: ProxyRecord[];
  checkingIds: Set<string>;
  rotatingIds: Set<string>;
  onAddProxy: () => void;
  onEditProxy: (proxy: ProxyRecord) => void;
  onDeleteProxy: (id: string) => void;
  onCheckProxy: (id: string) => void;
  onRotateProxyIp: (id: string) => void;
  onCheckAllProxies: () => void;
}

export const ProxiesPage: React.FC<ProxiesPageProps> = ({
  proxies,
  checkingIds,
  rotatingIds,
  onAddProxy,
  onEditProxy,
  onDeleteProxy,
  onCheckProxy,
  onRotateProxyIp,
  onCheckAllProxies,
}) => {
  const [search, setSearch] = useState('');

  const filtered = proxies.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.host.toLowerCase().includes(q) ||
      (p.externalIp || '').toLowerCase().includes(q) ||
      (p.country || '').toLowerCase().includes(q) ||
      (p.timezone || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex flex-col h-full gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-white tracking-tight">Proxy Manager</h1>
          <p className="text-xs text-slate-400">
            HTTP, HTTPS, and SOCKS5 proxies with automatic IP/Geo/Timezone detection and local auth bridge.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search host, IP, country..."
            className="w-52 rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            onClick={onCheckAllProxies}
            disabled={proxies.length === 0 || checkingIds.size > 0}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#141a26] hover:bg-slate-800 disabled:opacity-40 px-3 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingIds.size > 0 ? 'animate-spin' : ''}`} />
            Check All
          </button>
          <button
            type="button"
            onClick={onAddProxy}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add / Import Proxies
          </button>
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="proxies-table-heading"
        className="table-wrapper flex-1"
      >
        <h2 id="proxies-table-heading" className="sr-only">
          Proxies Table
        </h2>
        <table>
          <thead>
            <tr>
              <th>Proxy</th>
              <th>Protocol & Endpoint</th>
              <th>Status & Latency</th>
              <th>External IP</th>
              <th>Geo & Auto-Timezone</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-14 text-center text-slate-500">
                  <div className="flex flex-col items-center gap-2">
                    <Globe className="w-8 h-8 text-slate-700" />
                    <div className="text-sm font-medium text-slate-400">No proxies configured</div>
                    <button
                      type="button"
                      onClick={onAddProxy}
                      className="mt-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      Add Proxy (`host:port:user:pass`)
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              filtered.map((p) => {
                const isChecking = checkingIds.has(p.id);
                const isRotating = rotatingIds.has(p.id);
                const isExpired = Boolean(p.expiresAt && new Date(p.expiresAt).getTime() < Date.now());
                return (
                  <tr key={p.id}>
                    <td>
                      <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                        <span>{p.name}</span>
                        {isExpired && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30">
                            EXPIRED
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {p.id}
                        {p.expiresAt ? ` · exp ${p.expiresAt.slice(0, 10)}` : ''}
                      </div>
                    </td>
                    <td>
                      <div className="flex items-center gap-2 font-mono text-xs text-slate-200">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 uppercase">
                          {p.protocol}
                        </span>
                        <span>
                          {p.host}:{p.port}
                        </span>
                        {p.username && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                            AUTH
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <ProxyStatusBadge status={p.status} latencyMs={p.latencyMs} />
                    </td>
                    <td className="font-mono text-xs text-slate-300">
                      {p.externalIp || <span className="text-slate-600">—</span>}
                    </td>
                    <td>
                      {p.country || p.timezone ? (
                        <div className="space-y-0.5 text-xs">
                          <div className="flex items-center gap-1 text-slate-200">
                            <MapPin className="w-3 h-3 text-emerald-400" />
                            <span>
                              {p.city ? `${p.city}, ` : ''}
                              {p.country || 'Unknown'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {p.timezone || 'No TZ'}
                            {typeof p.latitude === 'number' && typeof p.longitude === 'number'
                              ? ` (${p.latitude.toFixed(2)}, ${p.longitude.toFixed(2)})`
                              : ''}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-600">Run Check Proxy to detect</span>
                      )}
                    </td>
                    <td>
                      <div className="flex items-center justify-end gap-1.5">
                        {p.rotationUrl && (
                          <button
                            type="button"
                            disabled={isRotating || isChecking}
                            onClick={() => onRotateProxyIp(p.id)}
                            title="Trigger Mobile/Rotating Proxy IP Change URL & Re-Check IP"
                            className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-50 px-2.5 py-1 text-xs font-medium text-amber-200 cursor-pointer"
                          >
                            <RefreshCw className={`w-3 h-3 ${isRotating ? 'animate-spin' : ''}`} />
                            {isRotating ? 'Rotating...' : 'Rotate IP'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isChecking}
                          onClick={() => onCheckProxy(p.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 disabled:opacity-50 px-2.5 py-1 text-xs font-medium text-indigo-300 cursor-pointer"
                        >
                          <Activity className={`w-3 h-3 ${isChecking ? 'animate-spin' : ''}`} />
                          {isChecking ? 'Checking...' : 'Check'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditProxy(p)}
                          className="p-1.5 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProxy(p.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
