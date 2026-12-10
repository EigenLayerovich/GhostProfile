import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Cookie,
  Copy,
  Edit3,
  FolderOpen,
  Globe,
  KeyRound,
  LayoutGrid,
  Lock,
  Monitor,
  Package,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  GroupRecord,
  OSPlatform,
  ProfileRecord,
  ProxyRecord,
  RunningProfileInfo,
} from '@shared/types';
import { ProfileStatusBadge } from '../components/StatusBadge';

interface ProfilesPageProps {
  profiles: ProfileRecord[];
  trashedProfiles: ProfileRecord[];
  groups: GroupRecord[];
  proxies: ProxyRecord[];
  runningMap: Map<string, RunningProfileInfo>;
  runningCount: number;
  launchingIds: Set<string>;
  onCreateProfile: () => void;
  onMassCreate: () => void;
  onEditProfile: (profile: ProfileRecord) => void;
  onBulkEdit: (profileIds: string[]) => void;
  onOpenCookies: (profile: ProfileRecord) => void;
  onOpenVault: (profile: ProfileRecord) => void;
  onExportBundle: (profileId: string) => void;
  onImportBundle: () => void;
  onTileWindows: () => void;
  onCloneProfile: (profileId: string) => void;
  onDeleteProfiles: (profileIds: string[]) => void;
  onRestoreProfile: (profileId: string) => void;
  onPermanentDelete: (profileId: string) => void;
  onEmptyTrash: () => void;
  onLaunchProfiles: (profileIds: string[]) => void;
  onStopProfiles: (profileIds: string[]) => void;
  onOpenBulkImport: () => void;
  onCreateGroup: (name: string) => void;
  onCopyText: (text: string, label: string) => void;
}

export const ProfilesPage: React.FC<ProfilesPageProps> = ({
  profiles,
  trashedProfiles,
  groups,
  proxies,
  runningMap,
  runningCount,
  launchingIds,
  onCreateProfile,
  onMassCreate,
  onEditProfile,
  onBulkEdit,
  onOpenCookies,
  onOpenVault,
  onExportBundle,
  onImportBundle,
  onTileWindows,
  onCloneProfile,
  onDeleteProfiles,
  onRestoreProfile,
  onPermanentDelete,
  onEmptyTrash,
  onLaunchProfiles,
  onStopProfiles,
  onOpenBulkImport,
  onCreateGroup,
  onCopyText,
}) => {
  const [viewMode, setViewMode] = useState<'active' | 'trash'>('active');
  const [search, setSearch] = useState('');
  const [selectedGroup, setSelectedGroup] = useState<string>('all');
  const [osFilter, setOsFilter] = useState<OSPlatform | 'all'>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [newGroupName, setNewGroupName] = useState('');
  const [showGroupInput, setShowGroupInput] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const proxyById = useMemo(() => new Map(proxies.map((p) => [p.id, p])), [proxies]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (selectedGroup !== 'all' && p.groupId !== selectedGroup) return false;
      if (osFilter !== 'all' && p.fingerprint.os !== osFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q)) ||
        p.fingerprint.webglRenderer.toLowerCase().includes(q)
      );
    });
  }, [profiles, search, selectedGroup, osFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visibleProfiles = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [search, selectedGroup, osFilter, pageSize]);

  const allSelected =
    visibleProfiles.length > 0 && visibleProfiles.every((p) => selectedIds.has(p.id));

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleProfiles.map((p) => p.id)));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedList = Array.from(selectedIds).filter((id) => profiles.some((p) => p.id === id));

  return (
    <div className="flex flex-col h-full gap-3.5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-lg font-bold text-white tracking-tight">Browser Profiles</h1>
            <p className="text-xs text-slate-400">
              Isolated Chromium workspaces with independent storage, proxy routing, and encrypted sessions.
            </p>
          </div>
          <div className="flex items-center rounded-lg bg-[#101520] border border-slate-800 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('active')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                viewMode === 'active' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Active ({profiles.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('trash');
                setSelectedIds(new Set());
              }}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                viewMode === 'trash' ? 'bg-rose-600/85 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Trash2 className="w-3 h-3" />
              Trash ({trashedProfiles.length})
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {viewMode === 'trash' ? (
            trashedProfiles.length > 0 && (
              <button
                type="button"
                onClick={onEmptyTrash}
                className="flex items-center gap-1.5 rounded-lg bg-rose-600/85 hover:bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Empty Trash ({trashedProfiles.length})
              </button>
            )
          ) : (
            <>
              {runningCount > 0 && (
                <button
                  type="button"
                  onClick={onTileWindows}
                  title="Arrange all open browser windows into a clean non-overlapping screen grid"
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition-colors cursor-pointer"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-emerald-400" />
                  Tile Windows ({runningCount})
                </button>
              )}
              <button
                type="button"
                onClick={onMassCreate}
                className="flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                Mass Create
              </button>
              <button
                type="button"
                onClick={onImportBundle}
                title="Import an encrypted .gpzip transferred profile bundle"
                className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#141a26] hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <Package className="w-3.5 h-3.5 text-indigo-400" />
                Import .gpzip
              </button>
              <button
                type="button"
                onClick={onOpenBulkImport}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#141a26] hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Bulk Import
              </button>
              <button
                type="button"
                onClick={onCreateProfile}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create Profile
              </button>
            </>
          )}
        </div>
      </div>

      {viewMode === 'trash' ? (
        <div className="flex-1 flex flex-col gap-3 min-h-0">
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
            Deleted profiles stay in Trash for <strong>7 days</strong> before automatic permanent removal. Restore any profile to recover its fingerprint, proxy assignment, and encrypted cookies.
          </div>
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="trash-table-heading"
            className="table-wrapper flex-1"
          >
            <h2 id="trash-table-heading" className="sr-only">
              Trashed Profiles Table
            </h2>
            <table>
              <thead>
                <tr>
                  <th>Profile</th>
                  <th>OS &amp; Fingerprint</th>
                  <th>Deleted At</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {trashedProfiles.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-14 text-center text-slate-500">
                      <Trash2 className="w-8 h-8 text-slate-700 mx-auto mb-2" />
                      Trash is empty.
                    </td>
                  </tr>
                ) : (
                  trashedProfiles.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="font-semibold text-slate-200">{p.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">{p.id}</div>
                      </td>
                      <td>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-semibold mr-2">
                          {p.fingerprint.os}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {p.fingerprint.screenWidth}×{p.fingerprint.screenHeight}
                        </span>
                      </td>
                      <td className="font-mono text-[11px] text-slate-400">
                        {p.deletedAt ? new Date(p.deletedAt).toLocaleString() : '—'}
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onRestoreProfile(p.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600/90 hover:bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-white cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => onPermanentDelete(p.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 px-2.5 py-1 text-xs font-semibold text-rose-200 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete Forever
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>

      {/* Group Pills + Search + Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#101520] border border-slate-800/80 rounded-xl p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedGroup('all')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              selectedGroup === 'all'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            All ({profiles.length})
          </button>
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedGroup(g.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                selectedGroup === g.id
                  ? 'bg-slate-800 text-white border border-slate-600'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 border border-transparent'
              }`}
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: g.color }} />
              {g.name}
            </button>
          ))}

          {showGroupInput ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newGroupName.trim()) {
                  onCreateGroup(newGroupName.trim());
                  setNewGroupName('');
                  setShowGroupInput(false);
                }
              }}
              className="flex items-center gap-1"
            >
              <input
                type="text"
                autoFocus
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Group name..."
                className="w-28 rounded bg-[#0b0e14] border border-slate-700 px-2 py-0.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                className="text-xs px-2 py-0.5 rounded bg-indigo-600 text-white cursor-pointer"
              >
                Add
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowGroupInput(true)}
              className="px-2 py-1 rounded-md text-xs text-slate-500 hover:text-indigo-300 hover:bg-slate-800/60 cursor-pointer"
              title="Add Group"
            >
              + Group
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={osFilter}
            onChange={(e) => setOsFilter(e.target.value as OSPlatform | 'all')}
            aria-label="Filter by OS"
            className="rounded-lg bg-[#0b0e14] border border-slate-700/80 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All OS</option>
            <option value="Windows">Windows</option>
            <option value="macOS">macOS</option>
            <option value="Linux">Linux</option>
            <option value="Android">Android</option>
            <option value="iOS">iOS</option>
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, tags, GPU..."
              className="w-56 rounded-lg bg-[#0b0e14] border border-slate-700/80 pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedList.length > 0 && (
        <div className="flex items-center justify-between rounded-lg border border-indigo-500/30 bg-indigo-950/30 px-3.5 py-2 text-xs">
          <div className="flex items-center gap-3">
            <span className="font-medium text-indigo-200">
              {selectedList.length} profile{selectedList.length > 1 ? 's' : ''} selected
            </span>
            {filtered.length > selectedList.length && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set(filtered.map((p) => p.id)))}
                className="text-indigo-400 hover:text-indigo-200 underline cursor-pointer"
              >
                Select all {filtered.length} matching
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onBulkEdit(selectedList)}
              className="flex items-center gap-1 rounded-md bg-indigo-600/90 hover:bg-indigo-500 px-2.5 py-1 text-white font-medium cursor-pointer"
            >
              <Sliders className="w-3 h-3" /> Bulk Edit
            </button>
            <button
              type="button"
              onClick={() => onLaunchProfiles(selectedList)}
              className="flex items-center gap-1 rounded-md bg-emerald-600/90 hover:bg-emerald-500 px-2.5 py-1 text-white font-medium cursor-pointer"
            >
              <Play className="w-3 h-3" /> Launch Selected
            </button>
            <button
              type="button"
              onClick={() => onStopProfiles(selectedList)}
              className="flex items-center gap-1 rounded-md bg-amber-600/80 hover:bg-amber-500 px-2.5 py-1 text-white font-medium cursor-pointer"
            >
              <Square className="w-3 h-3" /> Stop Selected
            </button>
            <button
              type="button"
              onClick={() => {
                onDeleteProfiles(selectedList);
                setSelectedIds(new Set());
              }}
              className="flex items-center gap-1 rounded-md bg-rose-600/80 hover:bg-rose-500 px-2.5 py-1 text-white font-medium cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Move to Trash
            </button>
          </div>
        </div>
      )}

      {/* High-Density Semantic Profiles Table */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="profiles-table-heading"
        className="table-wrapper flex-1"
      >
        <h2 id="profiles-table-heading" className="sr-only">
          Browser Profiles Table
        </h2>
        <table>
          <thead>
            <tr>
              <th className="w-9">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="Select all profiles"
                />
              </th>
              <th>Profile</th>
              <th>Status</th>
              <th>OS & Hardware Fingerprint</th>
              <th>Proxy & Geo</th>
              <th>Group & Tags</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-14 text-center text-slate-500">
                  <div className="flex flex-col items-center gap-2">
                    <Monitor className="w-8 h-8 text-slate-700" />
                    <div className="text-sm font-medium text-slate-400">
                      {profiles.length === 0
                        ? 'No browser profiles yet'
                        : 'No profiles match your filter'}
                    </div>
                    {profiles.length === 0 && (
                      <div className="flex items-center gap-2 mt-1">
                        <button
                          type="button"
                          onClick={onCreateProfile}
                          className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          Create First Profile
                        </button>
                        <button
                          type="button"
                          onClick={onMassCreate}
                          className="flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 px-3.5 py-1.5 text-xs font-semibold text-indigo-200 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" /> Mass Create 100+
                        </button>
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              visibleProfiles.map((p) => {
                const runningInfo = runningMap.get(p.id);
                const isRunning = Boolean(runningInfo);
                const isLaunching = launchingIds.has(p.id);
                const proxy = p.proxyId ? proxyById.get(p.proxyId) : null;

                return (
                  <tr key={p.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(p.id)}
                        onChange={() => toggleOne(p.id)}
                        aria-label={`Select ${p.name}`}
                      />
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <div>
                          <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                            {p.name}
                            {p.hasEncryptedSession && (
                              <span
                                title="Encrypted cookies/session saved in SQLite"
                                className="text-emerald-400/90"
                              >
                                <Lock className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 flex items-center gap-2">
                            <span>{p.id}</span>
                            {p.notes && (
                              <span className="truncate max-w-[180px] text-slate-400 font-sans">
                                · {p.notes}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-col items-start gap-1">
                        <ProfileStatusBadge running={isRunning} />
                        {runningInfo &&
                          (runningInfo.cdpEnabled && runningInfo.wsEndpoint ? (
                            <button
                              type="button"
                              onClick={() =>
                                onCopyText(runningInfo.wsEndpoint!, 'CDP WebSocket URL')
                              }
                              className="inline-flex items-center gap-1 text-[10px] font-mono text-indigo-300 hover:text-indigo-200 cursor-pointer"
                              title={runningInfo.wsEndpoint}
                            >
                              <Terminal className="w-2.5 h-2.5" />
                              CDP :{runningInfo.debugPort}
                            </button>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-300"
                              title="Running on Fingerprint-Chromium C++ engine with zero CDP port exposed"
                            >
                              C++ Stealth (No CDP)
                            </span>
                          ))}
                      </div>
                    </td>
                    <td>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 text-xs text-slate-200">
                          <span className="px-1.5 py-0.2 rounded bg-slate-800 border border-slate-700 text-[10px] font-semibold">
                            {p.fingerprint.os}
                          </span>
                          <span className="font-mono text-[11px] text-slate-300">
                            {p.fingerprint.screenWidth}×{p.fingerprint.screenHeight}
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {p.fingerprint.hardwareConcurrency}c/{p.fingerprint.deviceMemory}GB
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-[10px] text-amber-300/90">
                            WebRTC: {p.fingerprint.webrtcMode}
                          </span>
                        </div>
                        <div
                          className="text-[11px] text-slate-400 font-mono truncate max-w-[300px]"
                          title={p.fingerprint.webglRenderer}
                        >
                          {p.fingerprint.webglRenderer}
                        </div>
                      </div>
                    </td>
                    <td>
                      {proxy ? (
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1 text-xs font-mono text-slate-200">
                            <Globe className="w-3 h-3 text-indigo-400 shrink-0" />
                            <span>
                              {proxy.protocol.toUpperCase()} {proxy.host}:{proxy.port}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {proxy.country ? `${proxy.city ? `${proxy.city}, ` : ''}${proxy.country}` : 'Unchecked'}
                            {proxy.timezone ? ` · ${proxy.timezone}` : ''}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="text-xs text-slate-500">Direct</span>
                          <div className="text-[11px] text-slate-500">{p.fingerprint.timezone}</div>
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1">
                        {p.groupName && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-slate-800/90 text-slate-200 border border-slate-700"
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: p.groupColor || '#6366f1' }}
                            />
                            {p.groupName}
                          </span>
                        )}
                        {p.tags.slice(0, 2).map((t) => (
                          <span
                            key={t}
                            className="px-1.5 py-0.5 rounded text-[10px] bg-indigo-500/10 text-indigo-300 border border-indigo-500/20"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <div className="flex items-center justify-end gap-1.5">
                        {isRunning ? (
                          <button
                            type="button"
                            onClick={() => onStopProfiles([p.id])}
                            className="inline-flex items-center gap-1 rounded-md bg-rose-600/85 hover:bg-rose-500 px-2.5 py-1 text-xs font-semibold text-white transition-colors cursor-pointer"
                          >
                            <Square className="w-3 h-3" />
                            Stop
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isLaunching}
                            onClick={() => onLaunchProfiles([p.id])}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600/90 hover:bg-emerald-500 disabled:opacity-50 px-2.5 py-1 text-xs font-semibold text-white transition-colors cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            {isLaunching ? 'Starting...' : 'Open'}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenVault(p)}
                          title={
                            p.accountVault?.totpSecret
                              ? 'Account Vault & Live 2FA Code (configured)'
                              : 'Account Credentials Vault & 2FA TOTP'
                          }
                          className={`p-1.5 rounded-md cursor-pointer ${
                            p.accountVault
                              ? 'text-emerald-400 hover:bg-emerald-500/15'
                              : 'text-slate-400 hover:bg-slate-800 hover:text-emerald-300'
                          }`}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenCookies(p)}
                          title="Import / Export Cookies (JSON & Netscape)"
                          className="p-1.5 rounded-md text-slate-400 hover:bg-slate-800 hover:text-amber-300 cursor-pointer"
                        >
                          <Cookie className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onExportBundle(p.id)}
                          title="Export Encrypted Transfer Bundle (.gpzip)"
                          className="p-1.5 rounded-md text-slate-400 hover:bg-slate-800 hover:text-indigo-300 cursor-pointer"
                        >
                          <Package className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditProfile(p)}
                          title="Edit Profile"
                          className="p-1.5 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onCloneProfile(p.id)}
                          title="Clone Profile (Fresh Seeds)"
                          className="p-1.5 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void window.ghostApi.openDataFolder(p.id)}
                          title="Open User Data Dir"
                          className="p-1.5 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProfiles([p.id])}
                          title="Delete Profile"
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

      {/* Pagination Bar for Large Profile Sets (100+ / 500+) */}
      {filtered.length > 0 && (
        <div className="flex items-center justify-between text-xs text-slate-400 px-1">
          <div className="flex items-center gap-2">
            <span>
              Showing{' '}
              <strong className="text-slate-200">
                {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)}
              </strong>{' '}
              of <strong className="text-slate-200">{filtered.length}</strong> profiles
            </span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="rounded bg-[#101520] border border-slate-700/80 px-2 py-1 text-[11px] text-slate-200"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
              <option value={250}>250 / page</option>
            </select>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-[#101520] hover:bg-slate-800 disabled:opacity-40 px-2.5 py-1 text-slate-200 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <span className="px-2 font-mono text-[11px] text-slate-300">
                Page {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700/80 bg-[#101520] hover:bg-slate-800 disabled:opacity-40 px-2.5 py-1 text-slate-200 cursor-pointer"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
};
