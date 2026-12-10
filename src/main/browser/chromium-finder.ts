import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findInstalledBuiltInKernelPath } from './kernel-manager';

/**
 * Searches for GhostProfile's built-in isolated Chromium kernel first, then
 * falls back to common OS locations for Chrome, Edge, Chromium, or Brave.
 */
export function detectChromiumBinary(): string | null {
  const builtIn = findInstalledBuiltInKernelPath();
  if (builtIn) return builtIn;

  const platform = os.platform();
  const candidates: string[] = [];

  if (platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    const programFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';

    candidates.push(
      path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(programFiles, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(localAppData, 'Chromium', 'Application', 'chrome.exe')
    );
  } else if (platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium'
    );
  }

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function resolveChromiumBinary(configuredPath?: string): string {
  if (configuredPath && configuredPath.trim()) {
    const trimmed = configuredPath.trim();
    if (fs.existsSync(trimmed)) {
      return trimmed;
    }
    throw new Error(`Configured Chromium binary not found at: ${trimmed}`);
  }

  const detected = detectChromiumBinary();
  if (!detected) {
    throw new Error(
      'No Chromium/Chrome/Edge binary detected. Please set a Chromium binary path in Settings.'
    );
  }
  return detected;
}
