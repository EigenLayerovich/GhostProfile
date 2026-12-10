import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import type { BuiltInKernelInfo, KernelDownloadProgress, KernelFlavor } from '@shared/types';
import { getDataDir } from '../db/database';
import { getSettings, updateSettings } from '../db/settings-repo';

// Verified stable release of adryfish/fingerprint-chromium (full source, zero GPU-canvas deadlock)
const FINGERPRINT_CHROMIUM_RELEASE_API =
  'https://api.github.com/repos/adryfish/fingerprint-chromium/releases/tags/148.0.7778.215';

const CFT_API_URL =
  'https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json';

interface KernelManifest {
  flavor: KernelFlavor;
  version: string;
  executablePath: string;
  installedAt: string;
}

interface GitHubReleaseResponse {
  tag_name: string;
  assets: Array<{
    name: string;
    size: number;
    browser_download_url: string;
  }>;
}

interface CftManifestResponse {
  channels: {
    Stable: {
      version: string;
      downloads: {
        chrome: Array<{ platform: string; url: string }>;
      };
    };
  };
}

let activeDownloadPromise: Promise<BuiltInKernelInfo> | null = null;

export function getKernelsRootDir(): string {
  const dir = path.join(getDataDir(), 'kernels');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getManifestPath(): string {
  return path.join(getKernelsRootDir(), 'kernel-manifest.json');
}

function readManifest(): KernelManifest | null {
  const manifestPath = getManifestPath();
  if (!fs.existsSync(manifestPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Partial<KernelManifest>;
    if (raw.executablePath && fs.existsSync(raw.executablePath)) {
      return {
        flavor:
          raw.flavor ||
          (raw.executablePath.toLowerCase().includes('fingerprint')
            ? 'fingerprint-chromium'
            : 'chrome-for-testing'),
        version: raw.version || 'unknown',
        executablePath: raw.executablePath,
        installedAt: raw.installedAt || '',
      };
    }
  } catch {}
  return null;
}

export function findInstalledBuiltInKernelPath(): string | null {
  return readManifest()?.executablePath ?? null;
}

export function detectKernelFlavor(executablePath: string): KernelFlavor {
  const manifest = readManifest();
  if (
    manifest &&
    manifest.executablePath.toLowerCase() === executablePath.trim().toLowerCase()
  ) {
    return manifest.flavor;
  }
  const lower = executablePath.toLowerCase();
  if (lower.includes('fingerprint-chromium') || lower.includes('ungoogled-chromium')) {
    return 'fingerprint-chromium';
  }
  if (lower.includes('chrome-win') || lower.includes('chrome-for-testing')) {
    return 'chrome-for-testing';
  }
  return 'system';
}

export function getBuiltInKernelInfo(): BuiltInKernelInfo {
  const installDir = getKernelsRootDir();
  const manifest = readManifest();
  const settings = getSettings();

  if (manifest) {
    const configured = settings.chromiumBinaryPath.trim();
    const inUse =
      configured.toLowerCase() === manifest.executablePath.toLowerCase() || !configured;
    return {
      installed: true,
      flavor: manifest.flavor,
      version: manifest.version,
      executablePath: manifest.executablePath,
      installDir,
      inUse,
    };
  }

  return {
    installed: false,
    flavor: null,
    version: null,
    executablePath: null,
    installDir,
    inUse: false,
  };
}

function fetchJson<T>(urlStr: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      urlStr,
      {
        headers: {
          'User-Agent': 'GhostProfile/0.1 (KernelManager)',
          Accept: 'application/vnd.github+json, application/json',
        },
        timeout: 20000,
      },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(fetchJson<T>(res.headers.location));
        }
        if ((res.statusCode || 500) >= 400) {
          res.resume();
          return reject(new Error(`Failed to fetch kernel release info (HTTP ${res.statusCode})`));
        }
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as T);
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('Kernel release request timed out')));
    req.on('error', reject);
  });
}

function downloadFileWithProgress(
  urlStr: string,
  destPath: string,
  onChunk: (downloaded: number, total: number) => void,
  redirectDepth = 0
): Promise<void> {
  if (redirectDepth > 8) {
    return Promise.reject(new Error('Too many redirects while downloading browser kernel'));
  }

  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.get(
      urlStr,
      { headers: { 'User-Agent': 'GhostProfile/0.1 (KernelManager)' } },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(
            downloadFileWithProgress(res.headers.location, destPath, onChunk, redirectDepth + 1)
          );
        }
        if ((res.statusCode || 500) >= 400) {
          res.resume();
          return reject(new Error(`Kernel download failed with HTTP ${res.statusCode}`));
        }

        const total = Number(res.headers['content-length'] || 0);
        let downloaded = 0;
        let lastEmit = 0;

        const fileStream = fs.createWriteStream(destPath);
        res.on('data', (chunk: Buffer) => {
          downloaded += chunk.length;
          const now = Date.now();
          if (now - lastEmit >= 120 || downloaded === total) {
            lastEmit = now;
            onChunk(downloaded, total);
          }
        });

        res.pipe(fileStream);
        fileStream.on('finish', () => {
          fileStream.close((err) => (err ? reject(err) : resolve()));
        });
        fileStream.on('error', (err) => {
          fs.rmSync(destPath, { force: true });
          reject(err);
        });
        res.on('error', (err) => {
          fileStream.destroy();
          fs.rmSync(destPath, { force: true });
          reject(err);
        });
      }
    );
    req.on('error', reject);
  });
}

function runCommandAsync(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (d: Buffer) => {
      stderr += d.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited with code ${code}: ${stderr.slice(0, 300)}`));
    });
  });
}

async function extractArchive(archivePath: string, targetDir: string): Promise<void> {
  fs.mkdirSync(targetDir, { recursive: true });
  const isTarXz = archivePath.endsWith('.tar.xz') || archivePath.endsWith('.tar.xz.tmp');

  if (os.platform() === 'win32') {
    try {
      await runCommandAsync('tar.exe', ['-xf', archivePath, '-C', targetDir]);
      return;
    } catch {
      await runCommandAsync('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${targetDir.replace(/'/g, "''")}' -Force`,
      ]);
      return;
    }
  }

  if (isTarXz) {
    await runCommandAsync('tar', ['-xf', archivePath, '-C', targetDir]);
  } else {
    await runCommandAsync('unzip', ['-q', '-o', archivePath, '-d', targetDir]);
  }
}

function findExecutableRecursive(dir: string, targetNames: string[], maxDepth = 4): string | null {
  if (maxDepth < 0 || !fs.existsSync(dir)) return null;
  const lowerTargets = new Set(targetNames.map((n) => n.toLowerCase()));
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.isFile() && lowerTargets.has(entry.name.toLowerCase())) {
      return path.join(dir, entry.name);
    }
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const found = findExecutableRecursive(path.join(dir, entry.name), targetNames, maxDepth - 1);
      if (found) return found;
    }
  }
  return null;
}

async function resolveDownloadTarget(requestedFlavor?: 'fingerprint-chromium' | 'chrome-for-testing'): Promise<{
  flavor: 'fingerprint-chromium' | 'chrome-for-testing';
  version: string;
  url: string;
  ext: string;
  exeNames: string[];
}> {
  const platform = os.platform();
  const arch = os.arch();

  // Fingerprint-Chromium ships native Win64 & Linux64 builds; macOS falls back to Chrome for Testing
  const effectiveFlavor: 'fingerprint-chromium' | 'chrome-for-testing' =
    requestedFlavor === 'chrome-for-testing' || platform === 'darwin'
      ? 'chrome-for-testing'
      : 'fingerprint-chromium';

  if (effectiveFlavor === 'fingerprint-chromium') {
    const release = await fetchJson<GitHubReleaseResponse>(FINGERPRINT_CHROMIUM_RELEASE_API);
    const version = release.tag_name;
    const asset =
      platform === 'win32'
        ? release.assets.find((a) => a.name.endsWith('_windows_x64.zip'))
        : release.assets.find((a) => a.name.endsWith('_linux.tar.xz'));

    if (!version || !asset?.browser_download_url) {
      throw new Error(`No Fingerprint-Chromium release asset found for ${platform}`);
    }

    return {
      flavor: 'fingerprint-chromium',
      version,
      url: asset.browser_download_url,
      ext: asset.name.endsWith('.tar.xz') ? '.tar.xz' : '.zip',
      exeNames: platform === 'win32' ? ['chrome.exe'] : ['chrome', 'chromium'],
    };
  }

  // Chrome for Testing fallback
  const manifest = await fetchJson<CftManifestResponse>(CFT_API_URL);
  const stable = manifest.channels?.Stable;
  const platformKey =
    platform === 'win32'
      ? arch === 'ia32'
        ? 'win32'
        : 'win64'
      : platform === 'darwin'
        ? arch === 'arm64'
          ? 'mac-arm64'
          : 'mac-x64'
        : 'linux64';

  const dlEntry = stable?.downloads?.chrome?.find((d) => d.platform === platformKey);
  if (!stable?.version || !dlEntry?.url) {
    throw new Error(`No Chrome for Testing download available for platform: ${platformKey}`);
  }

  return {
    flavor: 'chrome-for-testing',
    version: stable.version,
    url: dlEntry.url,
    ext: '.zip',
    exeNames:
      platform === 'win32'
        ? ['chrome.exe']
        : platform === 'darwin'
          ? ['Google Chrome for Testing']
          : ['chrome'],
  };
}

export function downloadBuiltInKernel(
  onProgress: (p: KernelDownloadProgress) => void,
  requestedFlavor?: 'fingerprint-chromium' | 'chrome-for-testing'
): Promise<BuiltInKernelInfo> {
  if (activeDownloadPromise) return activeDownloadPromise;

  activeDownloadPromise = (async () => {
    const kernelsRoot = getKernelsRootDir();

    try {
      const label =
        requestedFlavor === 'chrome-for-testing'
          ? 'Chrome for Testing'
          : 'Fingerprint-Chromium (C++ Native Stealth)';

      onProgress({
        stage: 'resolving',
        percent: 2,
        downloadedBytes: 0,
        totalBytes: 0,
        message: `Resolving latest ${label} release...`,
      });

      const target = await resolveDownloadTarget(requestedFlavor);
      const folderName = `${target.flavor}-${target.version}`;
      const versionDir = path.join(kernelsRoot, folderName);
      const archivePath = path.join(kernelsRoot, `${folderName}${target.ext}.tmp`);

      // Clean old kernel folders to save disk space
      for (const entry of fs.readdirSync(kernelsRoot)) {
        if (
          (entry.startsWith('chromium-') ||
            entry.startsWith('fingerprint-chromium-') ||
            entry.startsWith('chrome-for-testing-')) &&
          entry !== folderName
        ) {
          fs.rmSync(path.join(kernelsRoot, entry), { recursive: true, force: true });
        }
      }

      let executablePath = findExecutableRecursive(versionDir, target.exeNames);

      if (!executablePath) {
        onProgress({
          stage: 'downloading',
          percent: 5,
          downloadedBytes: 0,
          totalBytes: 0,
          version: target.version,
          message: `Downloading ${target.flavor} v${target.version}...`,
        });

        await downloadFileWithProgress(target.url, archivePath, (downloaded, total) => {
          const dlPct = total > 0 ? Math.min(84, Math.round((downloaded / total) * 80) + 5) : 25;
          const mbDone = (downloaded / (1024 * 1024)).toFixed(1);
          const mbTotal = total > 0 ? (total / (1024 * 1024)).toFixed(1) : '?';
          onProgress({
            stage: 'downloading',
            percent: dlPct,
            downloadedBytes: downloaded,
            totalBytes: total,
            version: target.version,
            message: `Downloading ${target.flavor} v${target.version} (${mbDone} MB / ${mbTotal} MB)...`,
          });
        });

        onProgress({
          stage: 'extracting',
          percent: 88,
          downloadedBytes: 0,
          totalBytes: 0,
          version: target.version,
          message: `Extracting ${target.flavor} v${target.version}...`,
        });

        fs.rmSync(versionDir, { recursive: true, force: true });
        await extractArchive(archivePath, versionDir);
        fs.rmSync(archivePath, { force: true });

        executablePath = findExecutableRecursive(versionDir, target.exeNames);
      }

      if (!executablePath || !fs.existsSync(executablePath)) {
        throw new Error(`Extracted archive did not contain browser executable in ${versionDir}`);
      }

      if (os.platform() !== 'win32') {
        fs.chmodSync(executablePath, 0o755);
      }

      const savedManifest: KernelManifest = {
        flavor: target.flavor,
        version: target.version,
        executablePath,
        installedAt: new Date().toISOString(),
      };
      fs.writeFileSync(getManifestPath(), JSON.stringify(savedManifest, null, 2), 'utf8');

      // Activate newly installed kernel automatically
      updateSettings({ chromiumBinaryPath: executablePath });

      onProgress({
        stage: 'ready',
        percent: 100,
        downloadedBytes: 0,
        totalBytes: 0,
        version: target.version,
        executablePath,
        message: `${target.flavor === 'fingerprint-chromium' ? 'Fingerprint-Chromium (C++ Native)' : 'Chrome for Testing'} v${target.version} installed & activated!`,
      });

      return getBuiltInKernelInfo();
    } catch (err) {
      const msg = (err as Error).message || 'Unknown error downloading browser kernel';
      onProgress({
        stage: 'error',
        percent: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        message: msg,
      });
      throw err;
    } finally {
      activeDownloadPromise = null;
    }
  })();

  return activeDownloadPromise;
}

export function removeBuiltInKernel(): BuiltInKernelInfo {
  const kernelsRoot = getKernelsRootDir();
  const current = getBuiltInKernelInfo();
  const settings = getSettings();

  if (
    current.executablePath &&
    settings.chromiumBinaryPath.trim().toLowerCase() === current.executablePath.toLowerCase()
  ) {
    updateSettings({ chromiumBinaryPath: '' });
  }

  for (const entry of fs.readdirSync(kernelsRoot)) {
    fs.rmSync(path.join(kernelsRoot, entry), { recursive: true, force: true });
  }

  return getBuiltInKernelInfo();
}
