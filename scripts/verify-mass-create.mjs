import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import puppeteer from 'puppeteer-core';

async function run() {
  const dataDir = path.join(os.tmpdir(), `gp-mass-verify-${Date.now()}`);
  fs.mkdirSync(dataDir, { recursive: true });
  const port = 50468;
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

    const t0 = Date.now();
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/profiles/mass-create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        count: 120,
        namePrefix: 'Account',
        osStrategy: 'mixed_win_mac',
        webrtcMode: 'Disabled',
        proxyStrategy: 'none',
      }),
    }).then((r) => r.json());
    const elapsedMs = Date.now() - t0;

    const db = new Database(path.join(dataDir, 'ghostprofile.db'), { readonly: true });
    const rows = db.prepare('SELECT id, name, fingerprint_json FROM profiles').all();
    db.close();

    const canvasSeeds = new Set();
    const webglSeeds = new Set();
    const audioSeeds = new Set();
    const gpus = new Set();
    const osCounts = { Windows: 0, macOS: 0, Linux: 0 };
    let allWebRtcDisabled = true;

    for (const r of rows) {
      const fp = JSON.parse(r.fingerprint_json);
      canvasSeeds.add(fp.canvasSeed);
      webglSeeds.add(fp.webglSeed);
      audioSeeds.add(fp.audioSeed);
      gpus.add(fp.webglRenderer);
      osCounts[fp.os] = (osCounts[fp.os] || 0) + 1;
      if (fp.webrtcMode !== 'Disabled') allWebRtcDisabled = false;
    }

    console.log(`Mass created ${res.data.created} profiles in ${elapsedMs}ms`);
    console.log({
      totalRows: rows.length,
      uniqueCanvasSeeds: canvasSeeds.size,
      uniqueWebglSeeds: webglSeeds.size,
      uniqueAudioSeeds: audioSeeds.size,
      distinctGpus: gpus.size,
      osCounts,
      allWebRtcDisabled,
    });

    const [id1, id2] = res.data.profile_ids;
    const [s1, s2] = await Promise.all([
      fetch(`http://127.0.0.1:${port}/api/v1/browser/start?profile_id=${id1}&headless=1&start_url=https://browserleaks.com/webrtc`).then((r) => r.json()),
      fetch(`http://127.0.0.1:${port}/api/v1/browser/start?profile_id=${id2}&headless=1&start_url=https://browserleaks.com/webrtc`).then((r) => r.json()),
    ]);

    const b1 = await puppeteer.connect({ browserWSEndpoint: s1.data.ws.puppeteer });
    const b2 = await puppeteer.connect({ browserWSEndpoint: s2.data.ws.puppeteer });
    const p1 = (await b1.pages())[0];
    const p2 = (await b2.pages())[0];
    await new Promise((r) => setTimeout(r, 2000));

    const rtcInfo = await p1.evaluate(async () => {
      let rtcBlocked = false;
      try {
        new RTCPeerConnection();
      } catch {
        rtcBlocked = true;
      }
      const devices = navigator.mediaDevices ? await navigator.mediaDevices.enumerateDevices() : [];
      const text = document.body.innerText;
      return {
        rtcBlocked,
        mediaDevicesCount: devices.length,
        hasNoLeakText: text.includes('No Leak') || text.includes('False') || !/Local IP Address\s+192\./i.test(text),
        webdriver: navigator.webdriver,
      };
    });

    await Promise.all([
      p1.goto('https://browserleaks.com/canvas', { waitUntil: 'domcontentloaded', timeout: 30000 }),
      p2.goto('https://browserleaks.com/canvas', { waitUntil: 'domcontentloaded', timeout: 30000 }),
    ]);
    await new Promise((r) => setTimeout(r, 2000));

    const getSig = (p) =>
      p.evaluate(() => {
        const m = document.body.innerText.match(/Signature\s+([0-9a-fA-F]{8,})/);
        return m ? m[1] : '';
      });
    const sig1 = await getSig(p1);
    const sig2 = await getSig(p2);

    console.log('WebRTC check:', rtcInfo);
    console.log('BrowserLeaks /canvas signatures:', sig1, 'vs', sig2);

    b1.disconnect();
    b2.disconnect();
    await fetch(`http://127.0.0.1:${port}/api/v1/browser/stop?profile_id=${id1}`);
    await fetch(`http://127.0.0.1:${port}/api/v1/browser/stop?profile_id=${id2}`);

    if (
      rows.length !== 120 ||
      canvasSeeds.size !== 120 ||
      webglSeeds.size !== 120 ||
      audioSeeds.size !== 120 ||
      !allWebRtcDisabled ||
      !rtcInfo.rtcBlocked ||
      rtcInfo.mediaDevicesCount !== 0 ||
      rtcInfo.webdriver !== false ||
      !sig1 ||
      !sig2 ||
      sig1 === sig2
    ) {
      throw new Error('Verification assertions failed');
    }

    console.log('ALL 120-PROFILE MASS-CREATE + ZERO WEBRTC LEAK + UNIQUE CANVAS ASSERTIONS PASSED!');
  } finally {
    if (proc.pid) {
      spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    }
    await new Promise((r) => setTimeout(r, 600));
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
