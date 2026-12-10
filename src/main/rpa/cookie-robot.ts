import { EventEmitter } from 'node:events';
import puppeteer from 'puppeteer-core';
import type { CookieRobotInput, CookieRobotLog } from '@shared/types';
import { getProfileById, saveEncryptedCookies } from '../db/profiles-repo';
import { browserManager } from '../browser/browser-launcher';

class CookieRobotEngine extends EventEmitter {
  async run(input: CookieRobotInput): Promise<{ ok: boolean; logs: CookieRobotLog[] }> {
    const urls = (input.urls || [])
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u));

    if (urls.length === 0) {
      throw new Error('Provide at least one valid http(s) URL for Cookie Robot warm-up.');
    }

    const dwellMs = Math.max(800, Math.min(20000, Number(input.dwellMs) || 3000));
    const maxSites = Math.max(1, Math.min(urls.length, Number(input.maxSitesPerProfile) || urls.length));
    const headless = input.headless !== false;

    const logs: CookieRobotLog[] = [];
    const emit = (entry: Omit<CookieRobotLog, 'timestamp'>) => {
      const full: CookieRobotLog = { ...entry, timestamp: new Date().toISOString() };
      logs.push(full);
      this.emit('log', full);
    };

    let allOk = true;

    for (const profileId of input.profileIds) {
      const profile = getProfileById(profileId);
      if (!profile || profile.deletedAt) continue;

      const wasAlreadyRunning = browserManager.isRunning(profileId);
      emit({
        profileId,
        profileName: profile.name,
        status: 'info',
        message: `Starting warm-up (${maxSites} site${maxSites > 1 ? 's' : ''})...`,
      });

      try {
        const info = await browserManager.launchProfile(profileId, {
          headless,
          enableCdp: true,
          startUrl: 'about:blank',
        });

        if (!info.wsEndpoint) {
          throw new Error('Could not attach CDP session for Cookie Robot warm-up');
        }

        const session = browserManager.getSession(profileId);
        const browser =
          session?.browser ??
          (await puppeteer.connect({ browserWSEndpoint: info.wsEndpoint, defaultViewport: null }));
        const pages = await browser.pages();
        const page = pages[0] || (await browser.newPage());

        // Shuffle URLs slightly per profile so each profile builds natural varied history
        const shuffled = [...urls].sort(() => Math.random() - 0.5).slice(0, maxSites);

        for (const targetUrl of shuffled) {
          emit({
            profileId,
            profileName: profile.name,
            status: 'info',
            message: `Visiting ${targetUrl}`,
          });

          try {
            const cdp = await page.createCDPSession();
            await cdp.send('Page.navigate', { url: targetUrl });
            await new Promise((r) => setTimeout(r, Math.round(dwellMs * 0.6)));
            // Gentle natural scroll
            await cdp
              .send('Runtime.evaluate', {
                expression: 'window.scrollBy({ top: Math.floor(200 + Math.random() * 500), behavior: "smooth" })',
              })
              .catch(() => {});
            await new Promise((r) => setTimeout(r, Math.round(dwellMs * 0.4)));
            await cdp.detach().catch(() => {});
          } catch (navErr) {
            emit({
              profileId,
              profileName: profile.name,
              status: 'error',
              message: `Skipped ${targetUrl}: ${(navErr as Error).message}`,
            });
          }
        }

        // Persist collected cookies encrypted into SQLite
        let cookieCount = 0;
        try {
          const cdp = await page.createCDPSession();
          const res = (await cdp.send('Network.getAllCookies')) as { cookies?: unknown[] };
          await cdp.detach().catch(() => {});
          if (Array.isArray(res.cookies)) {
            cookieCount = res.cookies.length;
            saveEncryptedCookies(profileId, res.cookies);
          }
        } catch {}

        if (!session?.browser) browser.disconnect();
        if (!wasAlreadyRunning) {
          await browserManager.stopProfile(profileId);
        }

        emit({
          profileId,
          profileName: profile.name,
          status: 'success',
          message: `Warm-up finished — saved ${cookieCount} encrypted cookie(s).`,
        });
      } catch (err) {
        allOk = false;
        emit({
          profileId,
          profileName: profile.name,
          status: 'error',
          message: `Warm-up failed: ${(err as Error).message}`,
        });
        if (!wasAlreadyRunning) {
          await browserManager.stopProfile(profileId).catch(() => {});
        }
      }
    }

    return { ok: allOk, logs };
  }
}

export const cookieRobot = new CookieRobotEngine();
