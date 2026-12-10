import { EventEmitter } from 'node:events';
import { app } from 'electron';
import { autoUpdater } from 'electron-updater';
import type { UpdaterStatus } from '@shared/types';
import { getSettings } from './db/settings-repo';

class AppUpdaterManager extends EventEmitter {
  private status: UpdaterStatus = {
    state: 'idle',
    currentVersion: app.getVersion(),
    message: 'Up to date',
  };

  private initialized = false;

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      this.setStatus({ state: 'checking', message: 'Checking for updates...' });
    });

    autoUpdater.on('update-available', (info) => {
      this.setStatus({
        state: 'available',
        availableVersion: info.version,
        message: `Version ${info.version} is available and downloading...`,
      });
    });

    autoUpdater.on('update-not-available', () => {
      this.setStatus({
        state: 'not-available',
        message: `You are running the latest version (v${app.getVersion()}).`,
      });
    });

    autoUpdater.on('download-progress', (p) => {
      this.setStatus({
        state: 'downloading',
        percent: Math.round(p.percent),
        message: `Downloading update (${Math.round(p.percent)}%)...`,
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      this.setStatus({
        state: 'downloaded',
        availableVersion: info.version,
        percent: 100,
        message: `Version ${info.version} downloaded — click Restart to Install.`,
      });
    });

    autoUpdater.on('error', (err) => {
      this.setStatus({
        state: 'error',
        message: err?.message || 'Update check failed',
      });
    });
  }

  private setStatus(partial: Omit<UpdaterStatus, 'currentVersion'>): void {
    this.status = {
      ...partial,
      currentVersion: app.getVersion(),
    };
    this.emit('status-changed', this.status);
  }

  getStatus(): UpdaterStatus {
    return { ...this.status };
  }

  async checkForUpdates(): Promise<UpdaterStatus> {
    this.init();
    const settings = getSettings();

    if (!app.isPackaged) {
      this.setStatus({
        state: 'not-available',
        message: `Dev build (v${app.getVersion()}). Configure Update Feed URL in Settings or publish a GitHub Release for packaged auto-updates.`,
      });
      return this.getStatus();
    }

    if (settings.updateFeedUrl && settings.updateFeedUrl.trim()) {
      autoUpdater.setFeedURL({
        provider: 'generic',
        url: settings.updateFeedUrl.trim(),
      });
    } else {
      this.setStatus({
        state: 'not-available',
        message: `No Update Feed URL configured (current v${app.getVersion()}). Add your Cloudflare R2 / GitHub Releases URL in Settings.`,
      });
      return this.getStatus();
    }

    try {
      await autoUpdater.checkForUpdates();
    } catch (err) {
      this.setStatus({
        state: 'error',
        message: (err as Error).message,
      });
    }
    return this.getStatus();
  }

  installDownloadedUpdate(): void {
    if (this.status.state === 'downloaded') {
      autoUpdater.quitAndInstall();
    }
  }
}

export const appUpdater = new AppUpdaterManager();
