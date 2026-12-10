import { app, BrowserWindow, nativeTheme } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { closeDatabase, initDatabase } from './db/database';
import { getSettings } from './db/settings-repo';
import { authManager } from './auth/auth-manager';
import { registerIpcHandlers } from './ipc/ipc-handlers';
import { localApiServer } from './api/local-api-server';
import { browserManager } from './browser/browser-launcher';
import { appUpdater } from './updater';

let mainWindow: BrowserWindow | null = null;

// Single-instance lock (disabled only when GHOSTPROFILE_DATA_DIR is set for isolated test runs)
if (!process.env.GHOSTPROFILE_DATA_DIR) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on('second-instance', () => {
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
    });
  }
}

function resolveWindowIcon(): string | undefined {
  const candidates = [
    path.join(__dirname, '..', '..', 'build', 'icon.png'),
    path.join(process.resourcesPath || '', 'build', 'icon.png'),
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

function createMainWindow(): BrowserWindow {
  nativeTheme.themeSource = 'dark';

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#0b0e14',
    title: 'GhostProfile Personal — Isolated Browser Studio',
    icon: resolveWindowIcon(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  }

  win.on('closed', () => {
    mainWindow = null;
  });

  return win;
}

app.whenReady().then(async () => {
  initDatabase();
  await authManager.init();
  appUpdater.init();
  registerIpcHandlers();

  const settings = getSettings();
  if (settings.localApiEnabled) {
    try {
      const status = await localApiServer.start(settings.localApiPort);
      console.log(`[GhostProfile] Local API listening on ${status.baseUrl}`);
    } catch (err) {
      console.error('[GhostProfile] Failed to start Local API server:', err);
    }
  }

  mainWindow = createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});

let isQuitting = false;
app.on('before-quit', async (event) => {
  if (isQuitting) return;
  event.preventDefault();
  isQuitting = true;
  await browserManager.stopAll().catch(() => {});
  await localApiServer.stop().catch(() => {});
  closeDatabase();
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
