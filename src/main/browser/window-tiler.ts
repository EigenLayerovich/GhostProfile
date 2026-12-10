import { spawn } from 'node:child_process';
import { screen } from 'electron';
import puppeteer from 'puppeteer-core';
import { browserManager } from './browser-launcher';

interface WindowRect {
  pid: number | null;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Arranges all currently open profile browser windows into a clean non-overlapping
 * grid across the primary display's work area. Supports both CDP and Zero-CDP windows.
 */
export async function tileRunningBrowserWindows(): Promise<{ tiled: number }> {
  const running = browserManager.listRunning();
  if (running.length === 0) return { tiled: 0 };

  let workArea = { x: 0, y: 0, width: 1920, height: 1040 };
  try {
    workArea = screen.getPrimaryDisplay().workArea;
  } catch {}

  const count = running.length;
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const cellW = Math.max(360, Math.floor(workArea.width / cols));
  const cellH = Math.max(280, Math.floor(workArea.height / rows));

  let tiled = 0;
  const win32Targets: WindowRect[] = [];

  for (let i = 0; i < count; i++) {
    const info = running[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = workArea.x + col * cellW;
    const y = workArea.y + row * cellH;

    const session = browserManager.getSession(info.profileId);
    if (info.cdpEnabled && info.wsEndpoint) {
      try {
        const b =
          session?.browser ??
          (await puppeteer.connect({ browserWSEndpoint: info.wsEndpoint, defaultViewport: null }));
        const pages = await b.pages();
        if (pages.length > 0) {
          const cdp = await pages[0].createCDPSession();
          const { windowId } = (await cdp.send('Browser.getWindowForTarget')) as {
            windowId: number;
          };
          await cdp.send('Browser.setWindowBounds', {
            windowId,
            bounds: { left: x, top: y, width: cellW, height: cellH, windowState: 'normal' },
          });
          await cdp.detach().catch(() => {});
          tiled++;
        }
        if (!session?.browser) b.disconnect();
        continue;
      } catch {
        // Fall through to OS-level Win32 tiling if CDP fails
      }
    }

    if (process.platform === 'win32' && info.pid) {
      win32Targets.push({ pid: info.pid, x, y, width: cellW, height: cellH });
    }
  }

  if (process.platform === 'win32' && win32Targets.length > 0) {
    const payload = JSON.stringify(win32Targets);
    const psScript = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class WinTiler {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
}
"@
$items = ConvertFrom-Json '${payload.replace(/'/g, "''")}'
foreach ($item in $items) {
  $procs = Get-Process -Id $item.pid -ErrorAction SilentlyContinue
  if (-not $procs) {
    $procs = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($item.pid)" -ErrorAction SilentlyContinue | ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }
  }
  foreach ($p in $procs) {
    if ($p.MainWindowHandle -ne 0) {
      [WinTiler]::ShowWindow($p.MainWindowHandle, 9) | Out-Null
      [WinTiler]::MoveWindow($p.MainWindowHandle, [int]$item.x, [int]$item.y, [int]$item.width, [int]$item.height, $true) | Out-Null
    }
  }
}
`;
    await new Promise<void>((resolve) => {
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', psScript],
        { stdio: 'ignore', windowsHide: true }
      );
      child.once('close', () => resolve());
      child.once('error', () => resolve());
    });
    tiled += win32Targets.length;
  }

  return { tiled };
}
