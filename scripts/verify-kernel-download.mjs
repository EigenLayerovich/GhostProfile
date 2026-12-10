import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

async function run() {
  const dataDir = path.join(os.tmpdir(), `gp-kernel-verify-${Date.now()}`);
  fs.mkdirSync(dataDir, { recursive: true });
  const port = 50477;
  const exe = path.resolve('release', 'win-unpacked', 'GhostProfile.exe');

  const proc = spawn(exe, [], {
    env: { ...process.env, GHOSTPROFILE_DATA_DIR: dataDir, GHOSTPROFILE_API_PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/api/v1/status`);
        if (r.ok && (await r.json()).code === 0) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 300));
    }

    const before = await fetch(`http://127.0.0.1:${port}/api/v1/kernel`).then((r) => r.json());
    console.log('Kernel before download:', before.data);

    console.log('Downloading built-in isolated Chromium kernel via GhostProfile.exe...');
    const t0 = Date.now();
    const dlRes = await fetch(`http://127.0.0.1:${port}/api/v1/kernel/download`, {
      method: 'POST',
    }).then((r) => r.json());
    console.log(`Download + extract completed in ${((Date.now() - t0) / 1000).toFixed(1)}s:`, dlRes.data);

    if (!dlRes.data?.installed || !dlRes.data?.inUse || !fs.existsSync(dlRes.data.executablePath)) {
      throw new Error('Built-in kernel did not install cleanly');
    }

    // Create a profile and launch it using the built-in kernel (NOT system Chrome!)
    const created = await fetch(`http://127.0.0.1:${port}/api/v1/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'BuiltIn-Kernel-Test', os: 'macOS' }),
    }).then((r) => r.json());

    const started = await fetch(
      `http://127.0.0.1:${port}/api/v1/browser/start?profile_id=${created.data.id}&headless=1&start_url=https://browserleaks.com/javascript`
    ).then((r) => r.json());

    const browser = await puppeteer.connect({ browserWSEndpoint: started.data.ws.puppeteer });
    const page = (await browser.pages())[0];
    await new Promise((r) => setTimeout(r, 1500));
    const check = await page.evaluate(() => ({
      title: document.title,
      platform: navigator.platform,
      webdriver: navigator.webdriver,
    }));
    const browserVersion = await browser.version();
    console.log('Launched with built-in kernel:', { browserVersion, check });

    browser.disconnect();
    await fetch(`http://127.0.0.1:${port}/api/v1/browser/stop?profile_id=${created.data.id}`);

    if (!dlRes.data.executablePath.includes(dataDir) || check.platform !== 'MacIntel' || check.webdriver !== false) {
      throw new Error('Built-in kernel launch verification failed');
    }

    console.log('BUILT-IN ISOLATED CHROMIUM KERNEL DOWNLOAD + LAUNCH VERIFIED!');
  } finally {
    if (proc.pid) {
      spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    }
    await new Promise((r) => setTimeout(r, 800));
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
