import React, { useEffect, useState } from 'react';
import { Copy, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { AccountVault, ProfileRecord } from '@shared/types';
import { generateTotpCode } from '@shared/totp';
import { ModalDialog } from './ModalDialog';

interface VaultModalProps {
  open: boolean;
  profile: ProfileRecord | null;
  onClose: () => void;
  onSave: (profileId: string, vault: AccountVault | null) => Promise<void>;
  onCopyText: (text: string, label: string) => void;
}

const EMPTY_VAULT: AccountVault = {
  platform: '',
  username: '',
  email: '',
  password: '',
  recoveryEmail: '',
  totpSecret: '',
  notes: '',
};

export const VaultModal: React.FC<VaultModalProps> = ({
  open,
  profile,
  onClose,
  onSave,
  onCopyText,
}) => {
  const [vault, setVault] = useState<AccountVault>(EMPTY_VAULT);
  const [showPassword, setShowPassword] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open || !profile) return;
    setVault(profile.accountVault ? { ...profile.accountVault } : { ...EMPTY_VAULT });
    setShowPassword(false);
    setShowSecret(false);
    setNowMs(Date.now());
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(id);
  }, [open]);

  const totp = generateTotpCode(vault.totpSecret || '', nowMs);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      await onSave(profile.id, vault);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      title={profile ? `Account Vault & 2FA — ${profile.name}` : 'Account Vault & 2FA'}
      subtitle="Encrypted at rest in SQLite with AES-256-GCM. Includes a built-in RFC 6238 6-digit 2FA TOTP authenticator."
      maxWidthClass="max-w-xl"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            Close
          </button>
          <button
            type="submit"
            form="ghost-vault-form"
            disabled={saving}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            {saving ? 'Encrypting...' : 'Save Encrypted Vault'}
          </button>
        </>
      }
    >
      <form id="ghost-vault-form" onSubmit={handleSubmit} className="space-y-3.5 text-xs">
        {/* Live 2FA Authenticator Banner */}
        <div
          className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${
            totp.valid
              ? 'border-emerald-500/35 bg-emerald-950/20'
              : 'border-slate-800 bg-[#0d111a]'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
              <ShieldCheck className={`w-4 h-4 ${totp.valid ? 'text-emerald-400' : 'text-slate-500'}`} />
              Live 2FA Code (TOTP)
            </div>
            <div className="font-mono text-2xl font-bold tracking-[0.22em] text-white">
              {totp.valid ? `${totp.code.slice(0, 3)} ${totp.code.slice(3)}` : '--- ---'}
            </div>
            <div className="text-[11px] text-slate-400">
              {totp.valid
                ? `Refreshes in ${totp.remainingSeconds}s`
                : 'Paste a Base32 2FA secret key (or otpauth:// URI) below to generate live codes.'}
            </div>
          </div>

          <div className="flex flex-col items-end gap-2">
            <button
              type="button"
              disabled={!totp.valid}
              onClick={() => onCopyText(totp.code, '2FA code')}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Copy Code
            </button>
            {totp.valid && (
              <progress
                value={totp.remainingSeconds}
                max={totp.periodSeconds}
                className="w-24 h-1.5 rounded overflow-hidden"
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-400 mb-1 font-medium">Platform / Service</label>
            <input
              type="text"
              value={vault.platform}
              onChange={(e) => setVault({ ...vault, platform: e.target.value })}
              placeholder="e.g. Meta Ads, Amazon, TikTok"
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1 font-medium">Username / Handle</label>
            <div className="flex gap-1">
              <input
                type="text"
                value={vault.username}
                onChange={(e) => setVault({ ...vault, username: e.target.value })}
                placeholder="@handle"
                className="flex-1 rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
              />
              {vault.username && (
                <button
                  type="button"
                  onClick={() => onCopyText(vault.username, 'username')}
                  className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
                  title="Copy username"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-400 mb-1 font-medium">Login Email</label>
            <div className="flex gap-1">
              <input
                type="email"
                value={vault.email}
                onChange={(e) => setVault({ ...vault, email: e.target.value })}
                placeholder="account@domain.com"
                className="flex-1 rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
              />
              {vault.email && (
                <button
                  type="button"
                  onClick={() => onCopyText(vault.email, 'login email')}
                  className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
                  title="Copy email"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1 font-medium">Password</label>
            <div className="flex gap-1">
              <input
                type={showPassword ? 'text' : 'password'}
                value={vault.password}
                onChange={(e) => setVault({ ...vault, password: e.target.value })}
                placeholder="••••••••••••"
                className="flex-1 rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
                title={showPassword ? 'Hide' : 'Show'}
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
              {vault.password && (
                <button
                  type="button"
                  onClick={() => onCopyText(vault.password, 'password')}
                  className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
                  title="Copy password"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-400 mb-1 font-medium">Recovery Email / Phone</label>
            <input
              type="text"
              value={vault.recoveryEmail}
              onChange={(e) => setVault({ ...vault, recoveryEmail: e.target.value })}
              placeholder="backup@domain.com"
              className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-slate-100"
            />
          </div>

          <div>
            <label className="flex items-center gap-1 text-slate-400 mb-1 font-medium">
              <KeyRound className="w-3 h-3 text-amber-400" />
              2FA Secret Key (Base32 / otpauth://)
            </label>
            <div className="flex gap-1">
              <input
                type={showSecret ? 'text' : 'password'}
                value={vault.totpSecret}
                onChange={(e) => setVault({ ...vault, totpSecret: e.target.value })}
                placeholder="JBSWY3DPEHPK3PXP"
                className="flex-1 rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-amber-200"
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                className="p-2 rounded-lg border border-slate-700 text-slate-400 hover:text-white cursor-pointer"
              >
                {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-slate-400 mb-1 font-medium">Encrypted Security Notes / Backup Codes</label>
          <textarea
            rows={3}
            value={vault.notes}
            onChange={(e) => setVault({ ...vault, notes: e.target.value })}
            placeholder="Backup recovery codes, PINs, billing last-4, etc."
            className="w-full rounded-lg bg-[#0b0e14] border border-slate-700/80 px-3 py-2 font-mono text-[11px] text-slate-100"
          />
        </div>
      </form>
    </ModalDialog>
  );
};
