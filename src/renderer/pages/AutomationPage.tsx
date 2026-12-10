import React, { useEffect, useState } from 'react';
import {
  Bot,
  Cookie,
  Copy,
  Link2,
  Play,
  Plus,
  Radio,
  Save,
  Terminal,
  Trash2,
} from 'lucide-react';
import type {
  ApiStatusInfo,
  CookieRobotInput,
  CookieRobotLog,
  ProfileRecord,
  RpaAction,
  RpaActionType,
  RpaRunLog,
  RpaScriptRecord,
  RunningProfileInfo,
  SyncState,
} from '@shared/types';

interface AutomationPageProps {
  profiles: ProfileRecord[];
  runningProfiles: RunningProfileInfo[];
  rpaScripts: RpaScriptRecord[];
  rpaLogs: RpaRunLog[];
  cookieRobotLogs: CookieRobotLog[];
  syncState: SyncState;
  apiStatus: ApiStatusInfo | null;
  onRefreshScripts: () => Promise<void>;
  onUpdateSyncState: (state: SyncState) => Promise<void>;
  onRunCookieRobot: (input: CookieRobotInput) => Promise<void>;
  onClearLogs: () => void;
  onClearCookieRobotLogs: () => void;
  onCopyText: (text: string, label: string) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const AutomationPage: React.FC<AutomationPageProps> = ({
  profiles,
  runningProfiles,
  rpaScripts,
  rpaLogs,
  cookieRobotLogs,
  syncState,
  apiStatus,
  onRefreshScripts,
  onUpdateSyncState,
  onRunCookieRobot,
  onClearLogs,
  onClearCookieRobotLogs,
  onCopyText,
  onToast,
}) => {
  const [selectedScriptId, setSelectedScriptId] = useState<string>(rpaScripts[0]?.id ?? '');
  const [scriptName, setScriptName] = useState('');
  const [scriptDesc, setScriptDesc] = useState('');
  const [actions, setActions] = useState<RpaAction[]>([]);
  const [targetProfileIds, setTargetProfileIds] = useState<string[]>([]);
  const [runningRpa, setRunningRpa] = useState(false);

  // Cookie Robot state
  const [robotProfileIds, setRobotProfileIds] = useState<string[]>([]);
  const [robotUrlsText, setRobotUrlsText] = useState(
    'https://www.wikipedia.org\nhttps://www.bbc.com\nhttps://www.reddit.com\nhttps://news.ycombinator.com\nhttps://www.amazon.com'
  );
  const [robotDwellMs, setRobotDwellMs] = useState(3500);
  const [robotMaxSites, setRobotMaxSites] = useState(4);
  const [runningRobot, setRunningRobot] = useState(false);

  const [masterId, setMasterId] = useState<string>(syncState.masterProfileId ?? '');
  const [followerIds, setFollowerIds] = useState<string[]>(syncState.followerProfileIds);

  const profileById = new Map(profiles.map((p) => [p.id, p]));

  useEffect(() => {
    setMasterId(syncState.masterProfileId ?? runningProfiles[0]?.profileId ?? '');
    setFollowerIds(syncState.followerProfileIds);
  }, [syncState, runningProfiles]);

  useEffect(() => {
    const found = rpaScripts.find((s) => s.id === selectedScriptId) || rpaScripts[0];
    if (found) {
      setSelectedScriptId(found.id);
      setScriptName(found.name);
      setScriptDesc(found.description);
      setActions(found.actions);
    }
  }, [rpaScripts, selectedScriptId]);

  const handleNewScript = () => {
    setSelectedScriptId('');
    setScriptName('New Automation Flow');
    setScriptDesc('');
    setActions([
      { id: `a-${Date.now()}`, type: 'navigate', value: 'https://browserleaks.com/javascript' },
      { id: `a-${Date.now() + 1}`, type: 'wait', delayMs: 2000 },
    ]);
  };

  const handleSaveScript = async () => {
    const saved = await window.ghostApi.saveRpaScript({
      id: selectedScriptId || undefined,
      name: scriptName,
      description: scriptDesc,
      actions,
    });
    await onRefreshScripts();
    setSelectedScriptId(saved.id);
    onToast(`Saved RPA script "${saved.name}"`, 'success');
  };

  const handleDeleteScript = async () => {
    if (!selectedScriptId) return;
    await window.ghostApi.deleteRpaScript(selectedScriptId);
    setSelectedScriptId('');
    await onRefreshScripts();
    onToast('Deleted RPA script', 'info');
  };

  const handleRunScript = async () => {
    const ids = targetProfileIds.length
      ? targetProfileIds
      : runningProfiles.map((r) => r.profileId);

    if (ids.length === 0) {
      onToast('Launch at least one browser profile first to run RPA.', 'error');
      return;
    }

    let idToRun = selectedScriptId;
    if (!idToRun) {
      const saved = await window.ghostApi.saveRpaScript({
        name: scriptName || 'Quick Run',
        description: scriptDesc,
        actions,
      });
      idToRun = saved.id;
      await onRefreshScripts();
      setSelectedScriptId(saved.id);
    } else {
      await window.ghostApi.saveRpaScript({
        id: idToRun,
        name: scriptName,
        description: scriptDesc,
        actions,
      });
    }

    setRunningRpa(true);
    try {
      const res = await window.ghostApi.runRpaScript(idToRun, ids);
      onToast(
        res.ok
          ? `RPA finished across ${ids.length} active profile(s)`
          : 'RPA completed with errors (check logs)',
        res.ok ? 'success' : 'error'
      );
    } catch (err) {
      const cleaned = ((err as Error).message || String(err))
        .replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '')
        .replace('PLAN_LIMIT:', '')
        .trim();
      onToast(cleaned, 'error');
    } finally {
      setRunningRpa(false);
    }
  };

  const handleToggleSync = async () => {
    if (syncState.enabled) {
      await onUpdateSyncState({ enabled: false, masterProfileId: null, followerProfileIds: [] });
      onToast('Window Synchronizer disabled', 'info');
      return;
    }
    const resolvedMaster = masterId || runningProfiles[0]?.profileId || null;
    const resolvedFollowers = followerIds.length
      ? followerIds.filter((id) => id !== resolvedMaster)
      : runningProfiles.map((r) => r.profileId).filter((id) => id !== resolvedMaster);

    if (!resolvedMaster || resolvedFollowers.length === 0) {
      onToast('Need at least 2 running profiles (1 Master + 1 Follower) to enable Synchronizer.', 'error');
      return;
    }

    await onUpdateSyncState({
      enabled: true,
      masterProfileId: resolvedMaster,
      followerProfileIds: resolvedFollowers,
    });
    onToast(`Synchronizer active: 1 master → ${resolvedFollowers.length} follower(s)`, 'success');
  };

  const handleStartCookieRobot = async () => {
    const ids = robotProfileIds.length > 0 ? robotProfileIds : profiles.slice(0, 1).map((p) => p.id);
    if (ids.length === 0) {
      onToast('Create at least one profile to warm up with Cookie Robot.', 'error');
      return;
    }
    const urls = robotUrlsText
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter((u) => u.startsWith('http://') || u.startsWith('https://'));
    if (urls.length === 0) {
      onToast('Enter at least one valid https:// URL for Cookie Robot.', 'error');
      return;
    }
    setRunningRobot(true);
    try {
      await onRunCookieRobot({
        profileIds: ids,
        urls,
        dwellMs: Math.max(1000, robotDwellMs),
        maxSitesPerProfile: Math.max(1, robotMaxSites),
        headless: true,
      });
    } finally {
      setRunningRobot(false);
    }
  };

  const baseUrl = apiStatus?.baseUrl || 'http://127.0.0.1:50325';
  const sampleProfileId = profiles[0]?.id || 'gp-xxxxxxxx';

  return (
    <div className="flex flex-col h-full gap-4 overflow-y-auto pr-1">
      <div>
        <h1 className="text-lg font-bold text-white tracking-tight">
          Automation, Window Synchronizer & Local CDP API
        </h1>
        <p className="text-xs text-slate-400">
          Mirror user actions across active profiles, run saved RPA workflows, or attach external Playwright/Puppeteer scripts via Local REST API.
        </p>
      </div>

      {/* Top Row: Window Synchronizer + Local REST API */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Window Synchronizer Card */}
        <section className="rounded-xl border border-slate-800 bg-[#101520] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radio
                className={`w-4 h-4 ${
                  syncState.enabled ? 'text-emerald-400 animate-pulse' : 'text-indigo-400'
                }`}
              />
              <h2 className="text-sm font-semibold text-white">Window Synchronizer</h2>
            </div>

            <button
              type="button"
              onClick={handleToggleSync}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                syncState.enabled
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              {syncState.enabled ? 'Disable Sync' : 'Enable Sync'}
            </button>
          </div>

          <p className="text-xs text-slate-400">
            Replays clicks, text input, scrolling, and page navigations in real time from the Master browser window to selected Follower windows over CDP.
          </p>

          {runningProfiles.length < 2 ? (
            <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              Launch at least 2 profiles from the Profiles tab to use Window Synchronizer ({runningProfiles.length} active).
            </div>
          ) : (
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Master Window</label>
                <select
                  value={masterId}
                  disabled={syncState.enabled}
                  onChange={(e) => {
                    const nextMaster = e.target.value;
                    setMasterId(nextMaster);
                    setFollowerIds((prev) => prev.filter((id) => id !== nextMaster));
                  }}
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700 px-3 py-1.5 text-slate-100"
                >
                  {runningProfiles.map((r) => (
                    <option key={r.profileId} value={r.profileId}>
                      {profileById.get(r.profileId)?.name || r.profileId}{' '}
                      {r.debugPort ? `(:${r.debugPort})` : '(Zero-CDP Stealth)'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="text-slate-400 mb-1 font-medium">Follower Windows</div>
                <div className="flex flex-wrap gap-2">
                  {runningProfiles
                    .filter((r) => r.profileId !== masterId)
                    .map((r) => {
                      const checked = followerIds.includes(r.profileId);
                      return (
                        <label
                          key={r.profileId}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0b0e14] px-2.5 py-1 text-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            disabled={syncState.enabled}
                            checked={checked}
                            onChange={(e) => {
                              setFollowerIds((prev) =>
                                e.target.checked
                                  ? [...prev, r.profileId]
                                  : prev.filter((x) => x !== r.profileId)
                              );
                            }}
                          />
                          <span>{profileById.get(r.profileId)?.name || r.profileId}</span>
                        </label>
                      );
                    })}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Local REST API Reference Card */}
        <section className="rounded-xl border border-slate-800 bg-[#101520] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-indigo-400" />
              <h2 className="text-sm font-semibold text-white">Local Automation REST API</h2>
            </div>
            <span
              className={`text-[11px] font-mono px-2 py-0.5 rounded-full border ${
                apiStatus?.running
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
              }`}
            >
              {apiStatus?.running ? `LISTENING ${baseUrl}` : 'STOPPED'}
            </span>
          </div>

          <div className="space-y-1.5 text-[11px] font-mono">
            {[
              { label: 'Start Profile & Get CDP WS', url: `${baseUrl}/api/v1/browser/start?profile_id=${sampleProfileId}` },
              { label: 'Stop Profile', url: `${baseUrl}/api/v1/browser/stop?profile_id=${sampleProfileId}` },
              { label: 'List Active CDP Sessions', url: `${baseUrl}/api/v1/browser/active` },
            ].map((ep) => (
              <div
                key={ep.label}
                className="flex items-center justify-between gap-2 rounded-lg bg-[#0b0e14] border border-slate-800 px-2.5 py-1.5"
              >
                <div className="truncate">
                  <span className="text-indigo-400 mr-2">GET</span>
                  <span className="text-slate-300">{ep.url}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onCopyText(ep.url, ep.label)}
                  className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
                  title="Copy URL"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-lg bg-[#0b0e14] border border-slate-800 p-2.5 text-[11px] font-mono text-slate-300 overflow-x-auto">
            <div className="flex items-center justify-between text-slate-500 mb-1 font-sans">
              <span className="flex items-center gap-1">
                <Link2 className="w-3 h-3" /> Attach with Puppeteer / Playwright
              </span>
              <button
                type="button"
                onClick={() =>
                  onCopyText(
                    `const res = await fetch('${baseUrl}/api/v1/browser/start?profile_id=${sampleProfileId}').then(r => r.json());\nconst browser = await puppeteer.connect({ browserWSEndpoint: res.data.ws.puppeteer });`,
                    'Puppeteer snippet'
                  )
                }
                className="text-indigo-400 hover:text-indigo-300 cursor-pointer"
              >
                Copy snippet
              </button>
            </div>
            <pre className="text-[10.5px] leading-relaxed text-indigo-200/90">
{`const res = await fetch('${baseUrl}/api/v1/browser/start?profile_id=${sampleProfileId}').then(r => r.json());
const browser = await puppeteer.connect({ browserWSEndpoint: res.data.ws.puppeteer });`}
            </pre>
          </div>
        </section>
      </div>

      {/* Cookie Robot (Auto Warm-Up) */}
      <section className="rounded-xl border border-amber-500/25 bg-[#101520] p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cookie className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-semibold text-white">Cookie Robot (Automated Profile Warm-Up)</h2>
            </div>
            <button
              type="button"
              disabled={runningRobot || profiles.length === 0}
              onClick={() => void handleStartCookieRobot()}
              className="flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {runningRobot
                ? 'Warming Profiles...'
                : `Run Cookie Robot (${robotProfileIds.length || Math.min(1, profiles.length)})`}
            </button>
          </div>
          <p className="text-xs text-slate-400">
            Launches selected profiles headless, browses mainstream sites with human-like scrolling, and saves encrypted cookies directly into each profile&apos;s SQLite vault.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Seed URLs (one per line)</label>
              <textarea
                rows={4}
                value={robotUrlsText}
                onChange={(e) => setRobotUrlsText(e.target.value)}
                className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-2.5 py-2 font-mono text-[11px] text-slate-200 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Dwell / Site (ms)</label>
                  <input
                    type="number"
                    min={1000}
                    max={30000}
                    step={500}
                    value={robotDwellMs}
                    onChange={(e) => setRobotDwellMs(Number(e.target.value) || 3500)}
                    className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-2.5 py-1.5 font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Sites / Profile</label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={robotMaxSites}
                    onChange={(e) => setRobotMaxSites(Number(e.target.value) || 4)}
                    className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-2.5 py-1.5 font-mono text-slate-100"
                  />
                </div>
              </div>
              <div>
                <div className="text-slate-400 mb-1 font-medium">Target Profiles (first 12 shown)</div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {profiles.slice(0, 12).map((p) => {
                    const checked = robotProfileIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className="inline-flex items-center gap-1 rounded bg-[#0b0e14] border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setRobotProfileIds((prev) =>
                              e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id)
                            )
                          }
                        />
                        <span className="truncate max-w-[110px]">{p.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Cookie Robot Logs ({cookieRobotLogs.length})
            </h3>
            <button
              type="button"
              onClick={onClearCookieRobotLogs}
              className="text-[11px] text-slate-500 hover:text-slate-300 cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="flex-1 min-h-[140px] max-h-48 overflow-y-auto font-mono text-[11px] space-y-1 bg-[#080b11] rounded-lg border border-slate-800/80 p-2.5">
            {cookieRobotLogs.length === 0 ? (
              <div className="text-slate-600">Select profiles and click Run Cookie Robot to collect natural cookies.</div>
            ) : (
              cookieRobotLogs.map((log, idx) => (
                <div key={`${log.timestamp}-${idx}`} className="leading-snug">
                  <span className="text-slate-600">[{new Date(log.timestamp).toLocaleTimeString()}]</span>{' '}
                  <span className="text-amber-400">[{log.profileName}]</span>{' '}
                  <span
                    className={
                      log.status === 'error'
                        ? 'text-rose-400'
                        : log.status === 'success'
                          ? 'text-emerald-400'
                          : 'text-slate-300'
                    }
                  >
                    {log.message}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Bottom Row: RPA Script Builder & Live Execution Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-[340px]">
        <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#101520] p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-indigo-400" />
              <h2 className="text-sm font-semibold text-white">RPA Script Builder & Runner</h2>
            </div>

            <div className="flex items-center gap-1.5">
              <select
                value={selectedScriptId}
                onChange={(e) => setSelectedScriptId(e.target.value)}
                className="rounded-lg bg-[#0b0e14] border border-slate-700 px-2.5 py-1 text-xs text-slate-100"
              >
                {rpaScripts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleNewScript}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                + New
              </button>
              <button
                type="button"
                onClick={handleSaveScript}
                className="flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 hover:bg-indigo-500/25 px-2.5 py-1 text-xs text-indigo-200 cursor-pointer"
              >
                <Save className="w-3 h-3" /> Save
              </button>
              {selectedScriptId && (
                <button
                  type="button"
                  onClick={handleDeleteScript}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                  title="Delete Script"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <input
              type="text"
              value={scriptName}
              onChange={(e) => setScriptName(e.target.value)}
              placeholder="Script Name"
              className="rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-1.5 text-slate-100"
            />
            <input
              type="text"
              value={scriptDesc}
              onChange={(e) => setScriptDesc(e.target.value)}
              placeholder="Description..."
              className="rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-1.5 text-slate-100"
            />
          </div>

          {/* Steps List */}
          <div className="space-y-2 overflow-y-auto flex-1 max-h-56 pr-1">
            {actions.map((act, idx) => (
              <div
                key={act.id}
                className="flex items-center gap-2 rounded-lg bg-[#0b0e14] border border-slate-800 p-2 text-xs"
              >
                <span className="w-5 text-center font-mono text-[11px] text-slate-500">
                  {idx + 1}
                </span>
                <select
                  value={act.type}
                  onChange={(e) => {
                    const nextType = e.target.value as RpaActionType;
                    setActions((prev) =>
                      prev.map((a, i) => (i === idx ? { ...a, type: nextType } : a))
                    );
                  }}
                  className="rounded bg-[#151b29] border border-slate-700 px-2 py-1 text-indigo-300 font-medium"
                >
                  <option value="navigate">Navigate</option>
                  <option value="click">Click</option>
                  <option value="type">Type</option>
                  <option value="wait">Wait (ms)</option>
                  <option value="evaluate">Eval JS</option>
                </select>

                {(act.type === 'click' || act.type === 'type') && (
                  <input
                    type="text"
                    value={act.selector || ''}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((a, i) => (i === idx ? { ...a, selector: e.target.value } : a))
                      )
                    }
                    placeholder="CSS selector (e.g. input[name=q])"
                    className="flex-1 rounded bg-[#151b29] border border-slate-700 px-2 py-1 font-mono text-[11px] text-slate-200"
                  />
                )}

                {act.type === 'wait' ? (
                  <input
                    type="number"
                    value={act.delayMs ?? 1500}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((a, i) =>
                          i === idx ? { ...a, delayMs: Number(e.target.value) || 500 } : a
                        )
                      )
                    }
                    className="w-28 rounded bg-[#151b29] border border-slate-700 px-2 py-1 font-mono text-[11px] text-slate-200"
                  />
                ) : act.type !== 'click' ? (
                  <input
                    type="text"
                    value={act.value || ''}
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((a, i) => (i === idx ? { ...a, value: e.target.value } : a))
                      )
                    }
                    placeholder={
                      act.type === 'navigate'
                        ? 'https://...'
                        : act.type === 'evaluate'
                          ? 'document.title'
                          : 'Text to type...'
                    }
                    className="flex-1 rounded bg-[#151b29] border border-slate-700 px-2 py-1 font-mono text-[11px] text-slate-200"
                  />
                ) : null}

                <button
                  type="button"
                  onClick={() => setActions((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() =>
                setActions((prev) => [
                  ...prev,
                  { id: `act-${Date.now()}`, type: 'wait', delayMs: 1500 },
                ])
              }
              className="flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Step
            </button>

            <div className="flex items-center gap-2">
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {runningProfiles.map((r) => {
                  const selected = targetProfileIds.includes(r.profileId);
                  return (
                    <label
                      key={r.profileId}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0b0e14] border border-slate-700 text-slate-300 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={(e) =>
                          setTargetProfileIds((prev) =>
                            e.target.checked
                              ? [...prev, r.profileId]
                              : prev.filter((x) => x !== r.profileId)
                          )
                        }
                      />
                      <span>{profileById.get(r.profileId)?.name || r.profileId}</span>
                    </label>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={runningRpa || runningProfiles.length === 0}
                onClick={handleRunScript}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {runningRpa
                  ? 'Running...'
                  : `Run on ${targetProfileIds.length || runningProfiles.length} Active`}
              </button>
            </div>
          </div>
        </section>

        {/* Live RPA Execution Console */}
        <section className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0d111a] p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Execution Output ({rpaLogs.length})
            </h2>
            <button
              type="button"
              onClick={onClearLogs}
              className="text-[11px] text-slate-500 hover:text-slate-300 cursor-pointer"
            >
              Clear
            </button>
          </div>
          <div className="flex-1 overflow-y-auto font-mono text-[11px] space-y-1.5 bg-[#080b11] rounded-lg border border-slate-800/80 p-3">
            {rpaLogs.length === 0 ? (
              <div className="text-slate-600">No RPA output yet. Run a script on active profiles.</div>
            ) : (
              rpaLogs.map((log, i) => (
                <div key={`${log.timestamp}-${i}`} className="leading-snug">
                  <span className="text-slate-600">
                    [{new Date(log.timestamp).toLocaleTimeString()}]
                  </span>{' '}
                  <span className="text-indigo-400">[{log.profileName}]</span>{' '}
                  <span
                    className={
                      log.status === 'error'
                        ? 'text-rose-400'
                        : log.status === 'success'
                          ? 'text-emerald-400'
                          : 'text-slate-300'
                    }
                  >
                    {log.message}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
