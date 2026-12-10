import React, { useState } from 'react';
import { Ghost, Lock, Mail, Server, ShieldCheck, User } from 'lucide-react';
import type { AuthState } from '@shared/types';

interface AuthScreenProps {
  authState: AuthState;
  onAuthenticated: (state: AuthState) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ authState, onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [serverUrl, setServerUrl] = useState(authState.serverUrl);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (serverUrl.trim() && serverUrl.trim() !== authState.serverUrl) {
        await window.ghostApi.setAuthServerUrl(serverUrl.trim());
      }
      const nextState =
        mode === 'register'
          ? await window.ghostApi.registerAccount({ email, password, name })
          : await window.ghostApi.loginAccount({ email, password });
      onAuthenticated(nextState);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-screen bg-[#0b0e14] text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md space-y-5">
        {/* Brand Logo */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-2xl shadow-indigo-600/30">
            <Ghost className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">GhostProfile</h1>
          <p className="text-xs text-slate-400">
            Isolated multi-profile workspace browser for agencies, e-commerce operations &amp; multi-region QA.
          </p>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl border border-slate-800/90 bg-[#101520] p-6 shadow-2xl space-y-4">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#0b0e14] p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Create Free Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {mode === 'register' && (
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Your Name</label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex"
                    className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 pl-9 pr-3 py-2.5 text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Email Address</label>
              <div className="relative">
                <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 pl-9 pr-3 py-2.5 text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Password</label>
              <div className="relative">
                <Lock className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 pl-9 pr-3 py-2.5 text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2.5 text-rose-200 leading-relaxed">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-900/40 transition-colors cursor-pointer"
            >
              {loading
                ? 'Connecting...'
                : mode === 'register'
                  ? 'Create Free Account (5 Profiles Included)'
                  : 'Sign In to GhostProfile'}
            </button>
          </form>

          {/* Collapsible Auth Server URL */}
          <div className="pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setShowServerConfig((v) => !v)}
              className="flex items-center gap-1.5 text-[11px] text-slate-500 hover:text-slate-300 cursor-pointer"
            >
              <Server className="w-3 h-3" />
              {showServerConfig ? 'Hide Auth Server URL' : `Auth Server: ${serverUrl}`}
            </button>
            {showServerConfig && (
              <div className="mt-2 space-y-1">
                <input
                  type="url"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="https://api.yourdomain.com"
                  className="w-full rounded-lg bg-[#0b0e14] border border-slate-700 px-2.5 py-1.5 font-mono text-[11px] text-indigo-300"
                />
                <p className="text-[10px] text-slate-500">
                  Local dev: run <code className="text-slate-300">npm run server:start</code> on port 4000, or enter your deployed cloud server URL.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          Encrypted local session · Upgrade anytime via Stripe, Lemon Squeezy, or License Key
        </div>
      </div>
    </div>
  );
};
