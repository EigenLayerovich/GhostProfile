import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

async function run() {
  const dataDir = path.join(os.tmpdir(), `gp-cpp-stealth-${Date.now()}`);
  fs.mkdirSync(dataDir, { recursive: true });
  const port = 50488;
  const exe = path.resolve('release', 'win-unpacked', 'GhostProfile.exe');

  const proc = spawn(exe, [], {
    env: {
      ...process.env,
      GHOSTPROFILE_DATA_DIR: dataDir,
      GHOSTPROFILE_API_PORT: String(port),
      GHOSTPROFILE_BYPASS_AUTH: '1',
    },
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

    console.log('[Verify] Downloading Fingerprint-Chromium C++ Stealth Kernel from GitHub...');
    const t0 = Date.now();
    const dl = await fetch(`http://127.0.0.1:${port}/api/v1/kernel/download`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ flavor: 'fingerprint-chromium' }),
    }).then((r) => r.json());
    console.log(
      `[Verify] Downloaded & extracted in ${((Date.now() - t0) / 1000).toFixed(1)}s:`,
      dl.data
    );

    if (
      dl.code !== 0 ||
      dl.data.flavor !== 'fingerprint-chromium' ||
      !fs.existsSync(dl.data.executablePath)
    ) {
      throw new Error('Fingerprint-Chromium failed to install');
    }

    // Create 2 distinct profiles
    const profA = await fetch(`http://127.0.0.1:${port}/api/v1/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Cpp-Win-NYC',
        fingerprint: {
          os: 'Windows',
          platform: 'Win32',
          userAgent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
          screenWidth: 1920,
          screenHeight: 1080,
          devicePixelRatio: 1,
          timezone: 'America/New_York',
          locale: 'en-US',
          languages: ['en-US', 'en'],
          webrtcMode: 'Disabled',
          webrtcPublicIp: null,
          canvasSeed: 10101,
          webglSeed: 10102,
          audioSeed: 10103,
          webglVendor: 'Google Inc. (NVIDIA)',
          webglRenderer: 'ANGLE (NVIDIA, RTX 4070)',
          hardwareConcurrency: 12,
          deviceMemory: 16,
          fonts: ['Arial', 'Segoe UI'],
          geolocationLat: 40.7128,
          geolocationLon: -74.006,
          doNotTrack: null,
        },
      }),
    }).then((r) => r.json());

    const profB = await fetch(`http://127.0.0.1:${port}/api/v1/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Cpp-Mac-Berlin',
        fingerprint: {
          os: 'macOS',
          platform: 'MacIntel',
          userAgent:
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
          screenWidth: 1512,
          screenHeight: 982,
          devicePixelRatio: 2,
          timezone: 'Europe/Berlin',
          locale: 'de-DE',
          languages: ['de-DE', 'de'],
          webrtcMode: 'Disabled',
          webrtcPublicIp: null,
          canvasSeed: 90909,
          webglSeed: 90910,
          audioSeed: 90911,
          webglVendor: 'Google Inc. (Apple)',
          webglRenderer: 'ANGLE (Apple, Apple M2 Pro)',
          hardwareConcurrency: 6,
          deviceMemory: 8,
          fonts: ['Arial', 'Helvetica Neue'],
          geolocationLat: 52.52,
          geolocationLon: 13.405,
          doNotTrack: null,
        },
      }),
    }).then((r) => r.json());

    // 1. Verify Zero-CDP Stealth Launch (cdp=0)
    const zeroCdp = await fetch(
      `http://127.0.0.1:${port}/api/v1/browser/start?profile_id=${profA.data.id}&headless=1&cdp=0&start_url=about:blank`
    ).then((r) => r.json());
    console.log('[Verify] Zero-CDP Stealth launch result:', zeroCdp.data);
    const stopZero = await fetch(
      `http://127.0.0.1:${port}/api/v1/browser/stop?profile_id=${profA.data.id}`
    ).then((r) => r.json());

    // 2. Launch both in CDP inspection mode (real window, just like end users!)
    const startA = await fetch(
      `http://127.0.0.1:${port}/api/v1/browser/start?profile_id=${profA.data.id}&headless=0&start_url=https://example.com`
    ).then((r) => r.json());
    const startB = await fetch(
      `http://127.0.0.1:${port}/api/v1/browser/start?profile_id=${profB.data.id}&headless=0&start_url=https://example.com`
    ).then((r) => r.json());
    console.log('[Verify] Started CDP sessions:', {
      portA: startA.data.debug_port,
      portB: startB.data.debug_port,
    });

    const bA = await puppeteer.connect({
      browserWSEndpoint: startA.data.ws.puppeteer,
      protocolTimeout: 25000,
    });
    const bB = await puppeteer.connect({
      browserWSEndpoint: startB.data.ws.puppeteer,
      protocolTimeout: 25000,
    });
    const pA = (await bA.pages())[0];
    const pB = (await bB.pages())[0];
    await new Promise((r) => setTimeout(r, 2500));
    console.log('[Verify] Pages ready:', { urlA: pA.url(), urlB: pB.url() });

    // Use direct CDP Runtime.evaluate on the active page (compatible with Fingerprint-Chromium's anti-CDP Runtime.enable patch)
    const evalJson = async (page, expression, awaitPromise = false) => {
      const cdp = await page.createCDPSession();
      try {
        const res = await cdp.send('Runtime.evaluate', {
          expression,
          awaitPromise,
          returnByValue: true,
        });
        return res.result?.value;
      } finally {
        await cdp.detach().catch(() => {});
      }
    };

    const inspectMainAndWorker = async (page, label) => {
      console.log(`[Verify] Inspecting ${label} navigator + native C++ canvas...`);
      const mainRes = await evalJson(
        page,
        `(() => {
          const c = document.createElement('canvas');
          c.width = 240;
          c.height = 60;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#f60';
          ctx.fillRect(10, 10, 100, 30);
          ctx.fillStyle = '#069';
          ctx.font = '14px Arial';
          ctx.fillText('GhostProfile C++ Native Seed Check', 12, 24);
          const dataUrl = c.toDataURL();
          let hash = 0;
          for (let i = 0; i < dataUrl.length; i++) {
            hash = ((hash << 5) - hash + dataUrl.charCodeAt(i)) | 0;
          }
          return JSON.stringify({
            jsInjected: Boolean(window.__GHOSTPROFILE_INJECTED__),
            canvasSig: (hash >>> 0).toString(16).toUpperCase().padStart(8, '0'),
            main: {
              platform: navigator.platform,
              hardwareConcurrency: navigator.hardwareConcurrency,
              deviceMemory: navigator.deviceMemory,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              webdriver: navigator.webdriver,
              userAgent: navigator.userAgent,
            }
          });
        })()`,
        false
      ).then((s) => JSON.parse(s));
      console.log(`[Verify] ${label} navigator + native C++ canvas OK:`, {
        ...mainRes.main,
        canvasSig: mainRes.canvasSig,
      });

      // Spawn a Web Worker and read its result cleanly via window.__workerResult polling
      await evalJson(
        page,
        `(() => {
          window.__workerResult = null;
          const code = 'self.postMessage({ platform: navigator.platform, hardwareConcurrency: navigator.hardwareConcurrency, deviceMemory: navigator.deviceMemory, userAgent: navigator.userAgent });';
          const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
          const w = new Worker(url);
          w.onmessage = (e) => { window.__workerResult = e.data; w.terminate(); URL.revokeObjectURL(url); };
          w.onerror = (e) => { window.__workerResult = { error: e.message || 'err' }; w.terminate(); URL.revokeObjectURL(url); };
          return 'spawned';
        })()`,
        false
      );

      let worker = null;
      for (let i = 0; i < 25; i++) {
        await new Promise((r) => setTimeout(r, 150));
        const rawW = await evalJson(page, `window.__workerResult ? JSON.stringify(window.__workerResult) : ''`, false);
        if (rawW) {
          worker = JSON.parse(rawW);
          break;
        }
      }
      console.log(`[Verify] ${label} worker OK:`, worker);

      return { ...mainRes, worker };
    };

    const resA = await inspectMainAndWorker(pA, 'ProfileA');
    const resB = await inspectMainAndWorker(pB, 'ProfileB');

    // Also verify real live browserleaks.com/canvas signatures natively in C++!
    const navigateCdp = async (page, url) => {
      const cdp = await page.createCDPSession();
      try {
        await cdp.send('Page.navigate', { url });
      } finally {
        await cdp.detach().catch(() => {});
      }
    };
    await Promise.all([
      navigateCdp(pA, 'https://browserleaks.com/canvas'),
      navigateCdp(pB, 'https://browserleaks.com/canvas'),
    ]);
    await new Promise((r) => setTimeout(r, 3500));
    const blSigA = await evalJson(
      (await bA.pages())[0],
      `(document.body.innerText.match(/Signature\\s+([0-9a-fA-F]{8,})/) || [])[1] || ''`,
      false
    );
    const blSigB = await evalJson(
      (await bB.pages())[0],
      `(document.body.innerText.match(/Signature\\s+([0-9a-fA-F]{8,})/) || [])[1] || ''`,
      false
    );
    resA.canvasSig = blSigA;
    resB.canvasSig = blSigB;
    console.log('[Verify] Live BrowserLeaks /canvas native C++ signatures (ZERO JS overrides):', blSigA, 'vs', blSigB);

    bA.disconnect();
    bB.disconnect();
    await fetch(`http://127.0.0.1:${port}/api/v1/browser/stop?profile_id=${profA.data.id}`);
    await fetch(`http://127.0.0.1:${port}/api/v1/browser/stop?profile_id=${profB.data.id}`);

    const checks = [
      ['Zero-CDP launch opens NO debugPort and NO wsEndpoint', zeroCdp.data.cdp_enabled === false && zeroCdp.data.debug_port === null && zeroCdp.data.ws.puppeteer === null && zeroCdp.data.pid > 0],
      ['Zero-CDP process stops cleanly', stopZero.data.stopped === true],
      ['Kernel flavor detected as fingerprint-chromium', startA.data.kernel_flavor === 'fingerprint-chromium'],
      ['ZERO JS injection ran on Profile A', resA.jsInjected === false],
      ['ZERO JS injection ran on Profile B', resB.jsInjected === false],
      ['Profile A C++ hardwareConcurrency = 12 in BOTH Main Thread & Web Worker', resA.main.hardwareConcurrency === 12 && resA.worker.hardwareConcurrency === 12],
      ['Profile B C++ hardwareConcurrency = 6 in BOTH Main Thread & Web Worker', resB.main.hardwareConcurrency === 6 && resB.worker.hardwareConcurrency === 6],
      ['Profile A C++ platform = Win32 in BOTH Main Thread & Web Worker', resA.main.platform === 'Win32' && resA.worker.platform === 'Win32'],
      ['Profile B C++ platform = MacIntel in BOTH Main Thread & Web Worker', resB.main.platform === 'MacIntel' && resB.worker.platform === 'MacIntel'],
      ['Profile A C++ timezone = America/New_York', resA.main.timezone === 'America/New_York'],
      ['Profile B C++ timezone = Europe/Berlin', resB.main.timezone === 'Europe/Berlin'],
      ['Native C++ BrowserLeaks /canvas signatures exist & differ between A & B', Boolean(resA.canvasSig && resB.canvasSig && resA.canvasSig !== resB.canvasSig)],
    ];

    console.log('\n=== C++ FINGERPRINT-CHROMIUM STEALTH ASSERTIONS ===');
    let failed = 0;
    for (const [label, ok] of checks) {
      console.log(`${ok ? 'PASS' : 'FAIL'} | ${label}`);
      if (!ok) failed++;
    }
    if (failed > 0) throw new Error(`${failed} assertion(s) failed`);
    console.log(`\nALL ${checks.length} NATIVE C++ STEALTH & WEB WORKER ASSERTIONS PASSED!`);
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
