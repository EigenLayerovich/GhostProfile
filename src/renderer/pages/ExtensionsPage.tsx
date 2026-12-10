import React, { useState } from 'react';
import { FolderPlus, Puzzle, Trash2 } from 'lucide-react';
import type { ExtensionRecord, ExtensionScope, GroupRecord, ProfileRecord } from '@shared/types';

interface ExtensionsPageProps {
  extensions: ExtensionRecord[];
  groups: GroupRecord[];
  profiles: ProfileRecord[];
  onPickAndAdd: () => Promise<void>;
  onAddFromPath: (path: string) => Promise<void>;
  onToggle: (id: string, enabled: boolean) => Promise<void>;
  onSetScope: (id: string, scope: ExtensionScope, scopeIds: string[]) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const ExtensionsPage: React.FC<ExtensionsPageProps> = ({
  extensions,
  groups,
  profiles,
  onPickAndAdd,
  onAddFromPath,
  onToggle,
  onSetScope,
  onDelete,
}) => {
  const [manualPath, setManualPath] = useState('');
  const [adding, setAdding] = useState(false);

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualPath.trim()) return;
    setAdding(true);
    try {
      await onAddFromPath(manualPath.trim());
      setManualPath('');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex flex-col h-full gap-4 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-white tracking-tight">Browser Extensions</h1>
          <p className="text-xs text-slate-400">
            Install unpacked folders, .zip, or .crx Chrome extensions once — enabled extensions auto-load into every launched workspace profile.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onPickAndAdd()}
          className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <FolderPlus className="w-4 h-4" />
          Add Extension (Folder / .zip / .crx)
        </button>
      </div>

      {/* Quick Path Input */}
      <form
        onSubmit={handleManualAdd}
        className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#101520] p-3 text-xs"
      >
        <input
          type="text"
          value={manualPath}
          onChange={(e) => setManualPath(e.target.value)}
          placeholder="Or paste full path to an unpacked extension folder, .zip, or .crx file..."
          className="flex-1 rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-[11px] text-slate-100 focus:outline-none focus:border-indigo-500"
        />
        <button
          type="submit"
          disabled={adding || !manualPath.trim()}
          className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 disabled:opacity-40 px-3.5 py-2 font-semibold text-indigo-200 cursor-pointer"
        >
          {adding ? 'Installing...' : 'Install Path'}
        </button>
      </form>

      {/* Extensions Grid */}
      {extensions.length === 0 ? (
        <div className="flex-1 rounded-xl border border-slate-800 bg-[#101520] flex flex-col items-center justify-center py-16 text-center gap-2 text-slate-500">
          <Puzzle className="w-9 h-9 text-slate-700" />
          <div className="text-sm font-medium text-slate-300">No custom extensions installed yet</div>
          <p className="text-xs max-w-md text-slate-500">
            Add MetaMask, Rabby, uBlock Origin, Cookie-Editor, or custom Chrome extensions as an unpacked folder, .zip, or .crx archive.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {extensions.map((ext) => (
            <div
              key={ext.id}
              className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                ext.enabled
                  ? 'border-indigo-500/30 bg-[#101520]'
                  : 'border-slate-800 bg-[#0d111a] opacity-75'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center shrink-0">
                      <Puzzle className="w-4 h-4 text-indigo-400" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">{ext.name}</div>
                      <div className="text-[10px] font-mono text-slate-500">v{ext.version} · {ext.id}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDelete(ext.id)}
                    title="Remove Extension"
                    className="p-1.5 rounded text-slate-500 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-[11px] text-slate-400 line-clamp-2">{ext.description}</p>
                <div className="font-mono text-[10px] text-slate-600 truncate" title={ext.path}>
                  {ext.path}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-800/80 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">Load Scope:</span>
                  <select
                    value={ext.scope}
                    onChange={(e) => {
                      const nextScope = e.target.value as ExtensionScope;
                      void onSetScope(ext.id, nextScope, nextScope === 'global' ? [] : ext.scopeIds);
                    }}
                    className="rounded bg-[#0b0e14] border border-slate-700 px-2 py-1 text-[11px] text-slate-200"
                  >
                    <option value="global">All Profiles (Global)</option>
                    <option value="groups">Specific Groups</option>
                    <option value="profiles">Specific Profiles</option>
                  </select>
                </div>

                {ext.scope === 'groups' && (
                  <div className="flex flex-wrap gap-1.5">
                    {groups.map((g) => {
                      const checked = ext.scopeIds.includes(g.id);
                      return (
                        <label
                          key={g.id}
                          className="inline-flex items-center gap-1 rounded bg-[#0b0e14] border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const nextIds = e.target.checked
                                ? [...ext.scopeIds, g.id]
                                : ext.scopeIds.filter((x) => x !== g.id);
                              void onSetScope(ext.id, 'groups', nextIds);
                            }}
                          />
                          <span>{g.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {ext.scope === 'profiles' && (
                  <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                    {profiles.slice(0, 20).map((p) => {
                      const checked = ext.scopeIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          className="inline-flex items-center gap-1 rounded bg-[#0b0e14] border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const nextIds = e.target.checked
                                ? [...ext.scopeIds, p.id]
                                : ext.scopeIds.filter((x) => x !== p.id);
                              void onSetScope(ext.id, 'profiles', nextIds);
                            }}
                          />
                          <span className="truncate max-w-[100px]">{p.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ext.enabled}
                      onChange={(e) => void onToggle(ext.id, e.target.checked)}
                    />
                    <span>{ext.enabled ? 'Auto-load enabled' : 'Disabled'}</span>
                  </label>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      ext.enabled
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-slate-800 text-slate-500'
                    }`}
                  >
                    {ext.enabled ? 'ACTIVE' : 'OFF'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
