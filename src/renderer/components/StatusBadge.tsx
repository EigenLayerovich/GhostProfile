import React from 'react';
import type { ProxyStatus } from '@shared/types';

export const ProfileStatusBadge: React.FC<{ running: boolean }> = ({ running }) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium border ${
      running
        ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30'
        : 'bg-slate-800/80 text-slate-400 border-slate-700/60'
    }`}
  >
    <span
      className={`w-1.5 h-1.5 rounded-full ${
        running ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
      }`}
    />
    {running ? 'Running' : 'Stopped'}
  </span>
);

export const ProxyStatusBadge: React.FC<{ status: ProxyStatus; latencyMs?: number | null }> = ({
  status,
  latencyMs,
}) => {
  if (status === 'online') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium bg-emerald-500/12 text-emerald-300 border border-emerald-500/30">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
        Online{typeof latencyMs === 'number' ? ` · ${latencyMs}ms` : ''}
      </span>
    );
  }
  if (status === 'offline') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium bg-rose-500/12 text-rose-300 border border-rose-500/30">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
        Offline
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium bg-slate-800/80 text-slate-400 border border-slate-700/60">
      <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
      Unchecked
    </span>
  );
};
