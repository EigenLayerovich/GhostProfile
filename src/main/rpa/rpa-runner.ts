import { EventEmitter } from 'node:events';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import type { RpaAction, RpaRunLog, SyncState } from '@shared/types';
import { getRpaScriptById } from '../db/rpa-repo';
import { browserManager, type ActiveBrowserSession } from '../browser/browser-launcher';

async function resolveSessionBrowser(session: ActiveBrowserSession | undefined): Promise<Browser | null> {
  if (!session) return null;
  if (session.browser) return session.browser;
  if (session.info.wsEndpoint) {
    session.browser = await puppeteer.connect({
      browserWSEndpoint: session.info.wsEndpoint,
      defaultViewport: null,
    });
    return session.browser;
  }
  return null;
}

interface SyncEventPayload {
  type: 'click' | 'input' | 'scroll' | 'navigate';
  selector?: string;
  x?: number;
  y?: number;
  value?: string;
  scrollX?: number;
  scrollY?: number;
  url?: string;
}

class RpaAndSyncEngine extends EventEmitter {
  private syncState: SyncState = {
    enabled: false,
    masterProfileId: null,
    followerProfileIds: [],
  };

  private attachedMasterPage: Page | null = null;
  private navListener: ((frame: unknown) => void) | null = null;

  getSyncState(): SyncState {
    return { ...this.syncState, followerProfileIds: [...this.syncState.followerProfileIds] };
  }

  async setSyncState(next: SyncState): Promise<SyncState> {
    await this.detachMasterHooks();

    const runningIds = new Set(browserManager.listRunning().map((r) => r.profileId));
    const masterId = next.masterProfileId && runningIds.has(next.masterProfileId) ? next.masterProfileId : null;
    const followers = next.followerProfileIds.filter((id) => id !== masterId && runningIds.has(id));

    this.syncState = {
      enabled: Boolean(next.enabled && masterId && followers.length > 0),
      masterProfileId: masterId,
      followerProfileIds: followers,
    };

    if (this.syncState.enabled && masterId) {
      await this.attachMasterHooks(masterId);
    }

    this.emit('sync-changed', this.getSyncState());
    return this.getSyncState();
  }

  private async detachMasterHooks(): Promise<void> {
    if (this.attachedMasterPage && this.navListener) {
      try {
        this.attachedMasterPage.off('framenavigated', this.navListener as never);
      } catch {}
    }
    this.attachedMasterPage = null;
    this.navListener = null;
  }

  private async attachMasterHooks(masterProfileId: string): Promise<void> {
    const masterSession = browserManager.getSession(masterProfileId);
    const browser = await resolveSessionBrowser(masterSession);
    if (!browser) return;

    const pages = await browser.pages();
    const page = pages[0];
    if (!page) return;

    this.attachedMasterPage = page;

    // Expose bridge function once on master page
    try {
      await page.exposeFunction('__ghostSyncEmit', (payload: SyncEventPayload) => {
        void this.broadcastSyncEvent(payload);
      });
    } catch {
      // Already exposed on this page
    }

    const listenerScript = `(() => {
      if (window.__GHOST_SYNC_BOUND__) return;
      window.__GHOST_SYNC_BOUND__ = true;

      function cssPath(el) {
        if (!el || el.nodeType !== 1) return '';
        if (el.id) return '#' + CSS.escape(el.id);
        const parts = [];
        let cur = el;
        while (cur && cur.nodeType === 1 && parts.length < 4) {
          let sel = cur.tagName.toLowerCase();
          if (cur.name) sel += '[name="' + cur.name.replace(/"/g, '\\\\"') + '"]';
          else if (cur.className && typeof cur.className === 'string') {
            const cls = cur.className.trim().split(/\\s+/).slice(0, 2).join('.');
            if (cls) sel += '.' + cls;
          }
          parts.unshift(sel);
          cur = cur.parentElement;
        }
        return parts.join(' > ');
      }

      document.addEventListener('click', (e) => {
        if (typeof window.__ghostSyncEmit !== 'function') return;
        window.__ghostSyncEmit({
          type: 'click',
          selector: cssPath(e.target),
          x: e.clientX,
          y: e.clientY,
        });
      }, true);

      document.addEventListener('input', (e) => {
        if (typeof window.__ghostSyncEmit !== 'function') return;
        const target = e.target;
        if (target && ('value' in target)) {
          window.__ghostSyncEmit({
            type: 'input',
            selector: cssPath(target),
            value: String(target.value ?? ''),
          });
        }
      }, true);

      let scrollTimer = null;
      window.addEventListener('scroll', () => {
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
          if (typeof window.__ghostSyncEmit !== 'function') return;
          window.__ghostSyncEmit({
            type: 'scroll',
            scrollX: window.scrollX,
            scrollY: window.scrollY,
          });
        }, 80);
      }, { passive: true });
    })();`;

    const cdp = await page.createCDPSession();
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: listenerScript }).catch(() => {});
    await page.evaluate(listenerScript).catch(() => {});

    this.navListener = (frame: unknown) => {
      const f = frame as { parentFrame?: () => unknown; url?: () => string };
      if (f && typeof f.parentFrame === 'function' && f.parentFrame() === null && typeof f.url === 'function') {
        const url = f.url();
        if (url && !url.startsWith('about:')) {
          void this.broadcastSyncEvent({ type: 'navigate', url });
        }
      }
    };
    page.on('framenavigated', this.navListener as never);
  }

  private async broadcastSyncEvent(payload: SyncEventPayload): Promise<void> {
    if (!this.syncState.enabled) return;

    await Promise.all(
      this.syncState.followerProfileIds.map(async (followerId) => {
        const session = browserManager.getSession(followerId);
        const browser = await resolveSessionBrowser(session);
        if (!browser) return;
        try {
          const pages = await browser.pages();
          const page = pages[0];
          if (!page) return;

          if (payload.type === 'navigate' && payload.url) {
            if (page.url() !== payload.url) {
              await page.goto(payload.url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
            }
          } else if (payload.type === 'click') {
            if (payload.selector) {
              const clicked = await page
                .click(payload.selector)
                .then(() => true)
                .catch(() => false);
              if (!clicked && typeof payload.x === 'number' && typeof payload.y === 'number') {
                await page.mouse.click(payload.x, payload.y).catch(() => {});
              }
            } else if (typeof payload.x === 'number' && typeof payload.y === 'number') {
              await page.mouse.click(payload.x, payload.y).catch(() => {});
            }
          } else if (payload.type === 'input' && payload.selector) {
            await page
              .evaluate(
                ({ sel, val }) => {
                  const el = document.querySelector(sel) as HTMLInputElement | HTMLTextAreaElement | null;
                  if (el) {
                    el.value = val;
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                  }
                },
                { sel: payload.selector, val: payload.value ?? '' }
              )
              .catch(() => {});
          } else if (payload.type === 'scroll') {
            await page
              .evaluate(
                ({ x, y }) => window.scrollTo(x, y),
                { x: payload.scrollX ?? 0, y: payload.scrollY ?? 0 }
              )
              .catch(() => {});
          }
        } catch {
          // Follower tab closed or busy
        }
      })
    );
  }

  async runScript(scriptId: string, profileIds: string[]): Promise<{ ok: boolean; logs: RpaRunLog[] }> {
    const script = getRpaScriptById(scriptId);
    if (!script) {
      throw new Error(`RPA script not found: ${scriptId}`);
    }

    const logs: RpaRunLog[] = [];
    const emitLog = (entry: Omit<RpaRunLog, 'timestamp'>) => {
      const full: RpaRunLog = { ...entry, timestamp: new Date().toISOString() };
      logs.push(full);
      this.emit('rpa-log', full);
    };

    let allOk = true;

    await Promise.all(
      profileIds.map(async (profileId) => {
        const session = browserManager.getSession(profileId);
        const browser = await resolveSessionBrowser(session);
        if (!session || !browser) {
          allOk = false;
          emitLog({
            profileId,
            profileName: session?.profile.name || profileId,
            stepIndex: -1,
            actionType: 'wait',
            status: 'error',
            message: session
              ? 'Profile is running in Zero-CDP Stealth mode. Launch with CDP Automation enabled (or disable Zero-CDP in Settings) to run RPA.'
              : 'Profile is not running. Launch it before executing RPA scripts.',
          });
          return;
        }

        const pages = await browser.pages();
        const page = pages[0] || (await browser.newPage());

        for (let i = 0; i < script.actions.length; i++) {
          const action: RpaAction = script.actions[i];
          try {
            if (action.type === 'navigate') {
              const url = (action.value || '').trim();
              if (!url) throw new Error('Missing URL');
              emitLog({
                profileId,
                profileName: session.profile.name,
                stepIndex: i,
                actionType: action.type,
                status: 'info',
                message: `Navigating to ${url}`,
              });
              await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
            } else if (action.type === 'click') {
              const sel = (action.selector || '').trim();
              if (!sel) throw new Error('Missing CSS selector');
              await page.waitForSelector(sel, { timeout: 10000 });
              await page.click(sel);
            } else if (action.type === 'type') {
              const sel = (action.selector || '').trim();
              if (!sel) throw new Error('Missing CSS selector');
              await page.waitForSelector(sel, { timeout: 10000 });
              await page.click(sel);
              await page.type(sel, action.value || '', { delay: 35 });
            } else if (action.type === 'wait') {
              const ms = Number(action.delayMs) || 1000;
              await new Promise((r) => setTimeout(r, ms));
            } else if (action.type === 'evaluate') {
              const code = action.value || '';
              if (code) {
                await page.evaluate(code);
              }
            }

            emitLog({
              profileId,
              profileName: session.profile.name,
              stepIndex: i,
              actionType: action.type,
              status: 'success',
              message: `Completed step #${i + 1} (${action.type})`,
            });
          } catch (err) {
            allOk = false;
            emitLog({
              profileId,
              profileName: session.profile.name,
              stepIndex: i,
              actionType: action.type,
              status: 'error',
              message: `Step #${i + 1} failed: ${(err as Error).message}`,
            });
            break;
          }
        }
      })
    );

    return { ok: allOk, logs };
  }
}

export const rpaEngine = new RpaAndSyncEngine();
