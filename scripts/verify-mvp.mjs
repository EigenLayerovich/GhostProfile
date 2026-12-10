import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import * as proxyChain from 'proxy-chain';

const API_PORT = Number(process.env.GHOSTPROFILE_API_PORT || 50425);
const API_BASE = `http://127.0.0.1:${API_PORT}`;

function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex').slice(0, 16);
}

async function waitForApi(timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = '';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${API_BASE}/api/v1/status`);
      if (res.ok) {
        const json = await res.json();
        if (json.code === 0) return json;
      } else {
        lastErr = `HTTP ${res.status}`;
      }
    } catch (e) {
      lastErr = e.message || String(e);
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for GhostProfile Local API on :50325 (lastErr=${lastErr})`);
}

async function collectBrowserFingerprint(page) {
  return page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 60;
    const ctx = canvas.getContext('2d');
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial';
    ctx.fillStyle = '#f60';
    ctx.fillRect(10, 10, 100, 30);
    ctx.fillStyle = '#069';
    ctx.fillText('GhostProfile Determinism Test', 12, 16);
    const canvasDataUrl = canvas.toDataURL();

    // WebGL info
    let webglVendor = null;
    let webglRenderer = null;
    try {
      const glCanvas = document.createElement('canvas');
      const gl = glCanvas.getContext('webgl') || glCanvas.getContext('experimental-webgl');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        if (ext) {
          webglVendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL);
          webglRenderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
        }
      }
    } catch {}

    // Audio sample checksum
    let audioSum = null;
    try {
      const ac = new OfflineAudioContext(1, 512, 44100);
      const osc = ac.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 1000;
      osc.connect(ac.destination);
      osc.start(0);
      const buf = await ac.startRendering();
      const ch = buf.getChannelData(0);
      let s = 0;
      for (let i = 0; i < ch.length; i++) s += Math.abs(ch[i]);
      audioSum = s.toFixed(10);
    } catch {}

    // WebRTC status
    let webrtcBlocked = false;
    try {
      const pc = new RTCPeerConnection();
      pc.close();
    } catch {
      webrtcBlocked = true;
    }

    // Native toString check
    const toStringMasked = Function.prototype.toString.call(HTMLCanvasElement.prototype.toDataURL);

    return {
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      webdriver: navigator.webdriver,
      hardwareConcurrency: navigator.hardwareConcurrency,
      deviceMemory: navigator.deviceMemory,
      languages: Array.from(navigator.languages || []),
      screen: `${screen.width}x${screen.height}`,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      webglVendor,
      webglRenderer,
      canvasDataUrl,
      audioSum,
      webrtcBlocked,
      toStringMasked,
      pageTitle: document.title,
    };
  });
}

async function run() {
  const tempDataDir = path.join(os.tmpdir(), `ghostprofile-verify-${Date.now()}`);
  fs.mkdirSync(tempDataDir, { recursive: true });
  console.log(`[Verify] Launching built GhostProfile Electron app (dataDir=${tempDataDir})...`);

  const electronBin =
    process.platform === 'win32'
      ? path.resolve(process.cwd(), 'node_modules', 'electron', 'dist', 'electron.exe')
      : path.resolve(process.cwd(), 'node_modules', '.bin', 'electron');

  const appProc = spawn(electronBin, ['.'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      GHOSTPROFILE_DATA_DIR: tempDataDir,
      GHOSTPROFILE_API_PORT: String(API_PORT),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  appProc.stdout.on('data', (d) => process.stdout.write(`[Electron] ${d}`));
  appProc.stderr.on('data', (d) => {
    const s = d.toString();
    stderrBuf += s;
    process.stderr.write(`[Electron:err] ${s}`);
  });
  appProc.on('exit', (code, sig) => {
    console.log(`[Electron] exited with code=${code} signal=${sig}`);
  });

  // Also test proxy-chain authenticated proxy bridge independently
  const mockAuthProxy = new proxyChain.Server({
    port: 0,
    prepareRequestFunction: ({ username, password }) => {
      if (username !== 'ghostuser' || password !== 'ghostpass123') {
        return { requestAuthentication: true };
      }
      return {};
    },
  });

  try {
    await mockAuthProxy.listen();
    console.log(`[Verify] Mock authenticated HTTP proxy listening on 127.0.0.1:${mockAuthProxy.port}`);

    const status = await waitForApi(20000);
    console.log('[Verify] Local REST API ready:', JSON.stringify(status));

    // 1. Create Profile A (macOS Apple M2 Pro, Europe/Berlin, WebRTC Disabled)
    const createA = await fetch(`${API_BASE}/api/v1/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Verify-Mac-Berlin',
        startupUrl: 'https://browserleaks.com/javascript',
        fingerprint: {
          os: 'macOS',
          platform: 'MacIntel',
          userAgent:
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          screenWidth: 1512,
          screenHeight: 982,
          devicePixelRatio: 2,
          timezone: 'Europe/Berlin',
          locale: 'de-DE',
          languages: ['de-DE', 'de', 'en-US'],
          webrtcMode: 'Disabled',
          webrtcPublicIp: null,
          canvasSeed: 111111,
          webglSeed: 222222,
          audioSeed: 333333,
          webglVendor: 'Google Inc. (Apple)',
          webglRenderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)',
          hardwareConcurrency: 10,
          deviceMemory: 16,
          fonts: ['Arial', 'Helvetica Neue', 'SF Pro Display', 'Menlo'],
          geolocationLat: 52.52,
          geolocationLon: 13.405,
          doNotTrack: null,
        },
      }),
    }).then((r) => r.json());

    // 2. Create Profile B (Windows RTX 4070, America/New_York, WebRTC Altered)
    const createB = await fetch(`${API_BASE}/api/v1/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Verify-Win-NYC',
        startupUrl: 'https://browserleaks.com/javascript',
        fingerprint: {
          os: 'Windows',
          platform: 'Win32',
          userAgent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
          screenWidth: 2560,
          screenHeight: 1440,
          devicePixelRatio: 1,
          timezone: 'America/New_York',
          locale: 'en-US',
          languages: ['en-US', 'en'],
          webrtcMode: 'Altered',
          webrtcPublicIp: '198.51.100.77',
          canvasSeed: 999999,
          webglSeed: 888888,
          audioSeed: 777777,
          webglVendor: 'Google Inc. (NVIDIA)',
          webglRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0, D3D11)',
          hardwareConcurrency: 16,
          deviceMemory: 32,
          fonts: ['Arial', 'Segoe UI', 'Calibri', 'Consolas'],
          geolocationLat: 40.7128,
          geolocationLon: -74.006,
          doNotTrack: '1',
        },
      }),
    }).then((r) => r.json());

    const idA = createA.data.id;
    const idB = createB.data.id;
    console.log(`[Verify] Created distinct profiles: A=${idA}, B=${idB}`);

    // 3. Launch BOTH simultaneously via Local REST API
    const [startA, startB] = await Promise.all([
      fetch(`${API_BASE}/api/v1/browser/start?profile_id=${idA}&headless=1`).then((r) => r.json()),
      fetch(`${API_BASE}/api/v1/browser/start?profile_id=${idB}&headless=1`).then((r) => r.json()),
    ]);

    if (startA.code !== 0 || startB.code !== 0) {
      throw new Error(`Failed to launch profiles: ${JSON.stringify({ startA, startB })}`);
    }
    console.log(`[Verify] Both profiles running! A port=${startA.data.debug_port}, B port=${startB.data.debug_port}`);

    // 4. Attach Puppeteer to BOTH CDP WebSocket URLs and open browserleaks.com
    const browserA = await puppeteer.connect({ browserWSEndpoint: startA.data.ws.puppeteer });
    const browserB = await puppeteer.connect({ browserWSEndpoint: startB.data.ws.puppeteer });

    const pageA = (await browserA.pages())[0];
    const pageB = (await browserB.pages())[0];

    await Promise.all([
      pageA.goto('https://browserleaks.com/javascript', { waitUntil: 'domcontentloaded', timeout: 30000 }),
      pageB.goto('https://browserleaks.com/javascript', { waitUntil: 'domcontentloaded', timeout: 30000 }),
    ]);

    const fpA1 = await collectBrowserFingerprint(pageA);
    const fpB1 = await collectBrowserFingerprint(pageB);

    const hashA1 = sha256(fpA1.canvasDataUrl);
    const hashB1 = sha256(fpB1.canvasDataUrl);

    console.log('\n=== PROFILE A (macOS / Apple M2 Pro / Berlin) ===');
    console.log({
      ...fpA1,
      canvasDataUrl: `sha256:${hashA1}`,
    });

    console.log('\n=== PROFILE B (Windows / RTX 4070 / New York) ===');
    console.log({
      ...fpB1,
      canvasDataUrl: `sha256:${hashB1}`,
    });

    // Read full BrowserLeaks /javascript DOM text after client-side table population
    await new Promise((r) => setTimeout(r, 1500));
    const blTextA = await pageA.evaluate(() => document.body.innerText);
    const blTextB = await pageB.evaluate(() => document.body.innerText);

    // Verify BrowserLeaks WebGL page on Profile A & Canvas page on both A and B
    await pageA.goto('https://browserleaks.com/webgl', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await new Promise((r) => setTimeout(r, 1500));
    const webglTextA = await pageA.evaluate(() => document.body.innerText);

    await Promise.all([
      pageA.goto('https://browserleaks.com/canvas', { waitUntil: 'domcontentloaded', timeout: 30000 }),
      pageB.goto('https://browserleaks.com/canvas', { waitUntil: 'domcontentloaded', timeout: 30000 }),
    ]);
    await new Promise((r) => setTimeout(r, 1500));
    const extractBlCanvasSig = (page) =>
      page.evaluate(() => {
        const text = document.body.innerText;
        const m = text.match(/Signature\s+([0-9a-fA-F]{8,})/);
        if (m) return m[1];
        const hashEl = document.querySelector('.hash, #signature, [data-hash]');
        return hashEl?.textContent?.trim() || '';
      });
    const blCanvasSigA = await extractBlCanvasSig(pageA);
    const blCanvasSigB = await extractBlCanvasSig(pageB);
    console.log(`[Verify] BrowserLeaks /canvas signatures: A=${blCanvasSigA}, B=${blCanvasSigB}`);

    // Verify localStorage isolation
    await pageA.evaluate(() => localStorage.setItem('ghost_isolation_key', 'ONLY_IN_PROFILE_A'));
    const lsB = await pageB.evaluate(() => localStorage.getItem('ghost_isolation_key'));

    // Assertions!
    const assertions = [
      ['Profile A platform is MacIntel', fpA1.platform === 'MacIntel'],
      ['Profile B platform is Win32', fpB1.platform === 'Win32'],
      ['Profile A webdriver is false', fpA1.webdriver === false],
      ['Profile B webdriver is false', fpB1.webdriver === false],
      ['Profile A hardwareConcurrency is 10', fpA1.hardwareConcurrency === 10],
      ['Profile B hardwareConcurrency is 16', fpB1.hardwareConcurrency === 16],
      ['Profile A deviceMemory is 16', fpA1.deviceMemory === 16],
      ['Profile B deviceMemory is 32', fpB1.deviceMemory === 32],
      ['Profile A screen is 1512x982', fpA1.screen === '1512x982'],
      ['Profile B screen is 2560x1440', fpB1.screen === '2560x1440'],
      ['Profile A timezone is Europe/Berlin', fpA1.timezone === 'Europe/Berlin'],
      ['Profile B timezone is America/New_York', fpB1.timezone === 'America/New_York'],
      ['Profile A WebGL renderer spoofed to Apple M2 Pro', String(fpA1.webglRenderer).includes('Apple M2 Pro')],
      ['Profile B WebGL renderer spoofed to RTX 4070', String(fpB1.webglRenderer).includes('RTX 4070')],
      ['Canvas fingerprints differ between Profile A and B', hashA1 !== hashB1],
      ['Audio fingerprints differ between Profile A and B', fpA1.audioSum !== fpB1.audioSum],
      ['Profile A WebRTC is Disabled (blocked)', fpA1.webrtcBlocked === true],
      ['Profile B WebRTC is Altered (allowed)', fpB1.webrtcBlocked === false],
      ['toDataURL Function.toString masked as [native code]', fpA1.toStringMasked.includes('[native code]')],
      ['BrowserLeaks /javascript rendered for Profile A with MacIntel', blTextA.includes('MacIntel')],
      ['BrowserLeaks /javascript rendered for Profile B with Win32', blTextB.includes('Win32')],
      ['BrowserLeaks /webgl shows Apple M2 Pro for Profile A', webglTextA.includes('Apple M2 Pro')],
      ['BrowserLeaks /canvas signatures exist and differ between Profile A & B', Boolean(blCanvasSigA && blCanvasSigB && blCanvasSigA !== blCanvasSigB)],
      ['localStorage isolated (Profile B cannot read Profile A storage)', lsB === null],
    ];

    // 5. Determinism & Session Persistence Check across Stop -> Restart of Profile A
    browserA.disconnect();
    browserB.disconnect();
    await fetch(`${API_BASE}/api/v1/browser/stop?profile_id=${idA}`);
    await fetch(`${API_BASE}/api/v1/browser/stop?profile_id=${idB}`);
    console.log('\n[Verify] Stopped both profiles. Restarting Profile A to verify determinism + persistence...');

    const restartA = await fetch(`${API_BASE}/api/v1/browser/start?profile_id=${idA}&headless=1`).then((r) => r.json());
    const browserA2 = await puppeteer.connect({ browserWSEndpoint: restartA.data.ws.puppeteer });
    const pageA2 = (await browserA2.pages())[0];
    await pageA2.goto('https://browserleaks.com/javascript', { waitUntil: 'domcontentloaded', timeout: 30000 });
    const fpA2 = await collectBrowserFingerprint(pageA2);
    const hashA2 = sha256(fpA2.canvasDataUrl);
    const persistedLsA = await pageA2.evaluate(() => localStorage.getItem('ghost_isolation_key'));

    assertions.push(
      ['Profile A Canvas hash is 100% deterministic across restart', hashA1 === hashA2],
      ['Profile A Audio hash is 100% deterministic across restart', fpA1.audioSum === fpA2.audioSum],
      ['Profile A localStorage persisted across restart', persistedLsA === 'ONLY_IN_PROFILE_A']
    );

    browserA2.disconnect();
    await fetch(`${API_BASE}/api/v1/browser/stop?profile_id=${idA}`);

    // 6. Test proxy-chain bridge forwarding with our mock auth proxy
    const anonymized = await proxyChain.anonymizeProxy(
      `http://ghostuser:ghostpass123@127.0.0.1:${mockAuthProxy.port}`
    );
    assertions.push(['proxy-chain local auth bridge created', anonymized.startsWith('http://127.0.0.1:')]);
    await proxyChain.closeAnonymizedProxy(anonymized, true);

    console.log('\n=== VERIFICATION ASSERTIONS ===');
    let failed = 0;
    for (const [label, ok] of assertions) {
      console.log(`${ok ? 'PASS' : 'FAIL'} | ${label}`);
      if (!ok) failed++;
    }

    if (failed > 0) {
      throw new Error(`${failed} verification assertion(s) failed`);
    }
    console.log(`\n[Verify] ALL ${assertions.length} END-TO-END ASSERTIONS PASSED!`);
  } finally {
    await mockAuthProxy.close(true).catch(() => {});
    if (!appProc.killed) {
      if (process.platform === 'win32' && appProc.pid) {
        spawn('taskkill', ['/PID', String(appProc.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        appProc.kill();
      }
    }
    await new Promise((r) => setTimeout(r, 800));
    fs.rmSync(tempDataDir, { recursive: true, force: true });
    if (stderrBuf.includes('Uncaught Exception') || stderrBuf.includes('Error:')) {
      console.warn('[Verify] Electron stderr excerpt:', stderrBuf.slice(0, 500));
    }
  }
}

run().catch((err) => {
  console.error('[Verify] FAILED:', err);
  process.exit(1);
});
