import http from 'node:http';
import type { ApiStatusInfo, MassCreateInput, OSPlatform, ProfileInput } from '@shared/types';
import { generateCoherentFingerprint } from '@shared/fingerprint-presets';
import {
  createProfile,
  deleteProfile,
  listProfiles,
  getProfileById,
  massCreateProfiles,
} from '../db/profiles-repo';
import { browserManager } from '../browser/browser-launcher';
import { downloadBuiltInKernel, getBuiltInKernelInfo } from '../browser/kernel-manager';
import { authManager } from '../auth/auth-manager';

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw) as Record<string, unknown>);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

class LocalApiServer {
  private server: http.Server | null = null;
  private port = 50325;

  getStatus(): ApiStatusInfo {
    return {
      running: Boolean(this.server && this.server.listening),
      port: this.port,
      baseUrl: `http://127.0.0.1:${this.port}`,
    };
  }

  private sendJson(res: http.ServerResponse, statusCode: number, body: unknown): void {
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end(JSON.stringify(body, null, 2));
  }

  async start(port = 50325): Promise<ApiStatusInfo> {
    if (this.server && this.server.listening && this.port === port) {
      return this.getStatus();
    }
    await this.stop();
    this.port = port;

    const server = http.createServer(async (req, res) => {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        });
        return res.end();
      }

      try {
        const url = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
        const pathname = url.pathname;

        // GET /api/v1/kernel & POST /api/v1/kernel/download
        if (pathname === '/api/v1/kernel') {
          return this.sendJson(res, 200, { code: 0, msg: 'ok', data: getBuiltInKernelInfo() });
        }
        if (pathname === '/api/v1/kernel/download' && req.method === 'POST') {
          const body = (await readJsonBody(req).catch(() => ({}))) as Record<string, unknown>;
          const flavor =
            body.flavor === 'chrome-for-testing'
              ? 'chrome-for-testing'
              : 'fingerprint-chromium';
          const info = await downloadBuiltInKernel(() => {}, flavor);
          return this.sendJson(res, 200, { code: 0, msg: 'installed', data: info });
        }

        // GET /api/v1/status
        if (pathname === '/api/v1/status') {
          return this.sendJson(res, 200, {
            code: 0,
            msg: 'ok',
            data: {
              service: 'GhostProfile Local API',
              version: '0.1.0',
              active_profiles: browserManager.listRunning().length,
            },
          });
        }

        // POST /api/v1/profiles/mass-create
        if (pathname === '/api/v1/profiles/mass-create' && req.method === 'POST') {
          if (!authManager.canUseLocalApi()) {
            return this.sendJson(res, 403, { code: -1, msg: 'PLAN_LIMIT: Local REST API requires Starter, Pro, or Agency plan.' });
          }
          const body = await readJsonBody(req);
          const count = Number(body.count ?? 10);
          authManager.assertCanMassCreate(count);
          const result = massCreateProfiles({
            count,
            namePrefix: String(body.namePrefix ?? 'Account'),
            startIndex: Number(body.startIndex ?? 1),
            groupId: (body.groupId as string) ?? null,
            tags: Array.isArray(body.tags) ? (body.tags as string[]) : ['mass-created'],
            notes: String(body.notes ?? ''),
            osStrategy: (body.osStrategy as MassCreateInput['osStrategy']) || 'mixed_win_mac',
            webrtcMode: (body.webrtcMode as MassCreateInput['webrtcMode']) || 'Disabled',
            proxyStrategy: (body.proxyStrategy as MassCreateInput['proxyStrategy']) || 'none',
            autoMatchProxyGeo: body.autoMatchProxyGeo !== false,
            startupUrl: String(body.startupUrl ?? 'https://browserleaks.com/webrtc'),
          });
          return this.sendJson(res, 200, {
            code: 0,
            msg: `Created ${result.created} profiles`,
            data: {
              created: result.created,
              profile_ids: result.profiles.map((p) => p.id),
            },
          });
        }

        // GET / POST / DELETE /api/v1/profiles
        if (pathname === '/api/v1/profiles') {
          if (req.method === 'POST') {
            if (!authManager.canUseLocalApi()) {
              return this.sendJson(res, 403, { code: -1, msg: 'PLAN_LIMIT: Local REST API requires Starter, Pro, or Agency plan.' });
            }
            authManager.assertCanCreateProfiles(1);
            const body = await readJsonBody(req);
            const os = body.os as OSPlatform | undefined;
            const fp = (body.fingerprint as ProfileInput['fingerprint']) ?? generateCoherentFingerprint(os);
            const created = createProfile({
              name: String(body.name || `API Profile ${Date.now()}`),
              groupId: (body.groupId as string) ?? null,
              tags: Array.isArray(body.tags) ? (body.tags as string[]) : ['api'],
              notes: String(body.notes || ''),
              proxyId: (body.proxyId as string) ?? null,
              autoMatchProxyGeo: body.autoMatchProxyGeo !== false,
              startupUrl: String(body.startupUrl || 'https://browserleaks.com/javascript'),
              fingerprint: fp,
            });
            return this.sendJson(res, 200, { code: 0, msg: 'created', data: created });
          }

          if (req.method === 'DELETE') {
            const profileId = url.searchParams.get('profile_id');
            if (!profileId) {
              return this.sendJson(res, 400, { code: -1, msg: 'Missing profile_id query parameter' });
            }
            await browserManager.stopProfile(profileId).catch(() => {});
            const deleted = deleteProfile(profileId);
            if (deleted) browserManager.deleteProfileUserData(profileId);
            return this.sendJson(res, 200, { code: 0, msg: deleted ? 'deleted' : 'not_found', data: { deleted } });
          }

          const profiles = listProfiles();
          return this.sendJson(res, 200, {
            code: 0,
            msg: 'ok',
            data: {
              list: profiles.map((p) => ({
                profile_id: p.id,
                name: p.name,
                group: p.groupName,
                os: p.fingerprint.os,
                running: browserManager.isRunning(p.id),
              })),
            },
          });
        }

        // GET /api/v1/browser/start?profile_id=...&headless=0&start_url=...
        if (pathname === '/api/v1/browser/start') {
          if (!authManager.canUseLocalApi()) {
            return this.sendJson(res, 403, { code: -1, msg: 'PLAN_LIMIT: Local REST API requires Starter, Pro, or Agency plan.' });
          }
          const profileId = url.searchParams.get('profile_id') || url.searchParams.get('user_id');
          if (!profileId) {
            return this.sendJson(res, 400, { code: -1, msg: 'Missing profile_id query parameter' });
          }
          if (!getProfileById(profileId)) {
            return this.sendJson(res, 404, { code: -1, msg: `Profile not found: ${profileId}` });
          }
          authManager.assertCanLaunchBrowser(profileId);
          const headless = url.searchParams.get('headless') === '1' || url.searchParams.get('headless') === 'true';
          const startUrl = url.searchParams.get('start_url') || undefined;
          // Local REST API defaults to enableCdp: true (so Playwright/Puppeteer can connect), unless cdp=0 is explicitly requested
          const enableCdp = url.searchParams.get('cdp') !== '0';

          const info = await browserManager.launchProfile(profileId, { headless, startUrl, enableCdp });
          return this.sendJson(res, 200, {
            code: 0,
            msg: 'success',
            data: {
              profile_id: info.profileId,
              cdp_enabled: info.cdpEnabled,
              kernel_flavor: info.kernelFlavor,
              ws: {
                puppeteer: info.wsEndpoint,
                selenium: info.debugPort ? `127.0.0.1:${info.debugPort}` : null,
              },
              debug_port: info.debugPort,
              pid: info.pid,
              user_data_dir: info.userDataDir,
              proxy_bridge: info.proxyBridgeUrl,
            },
          });
        }

        // GET /api/v1/browser/stop?profile_id=...
        if (pathname === '/api/v1/browser/stop') {
          const profileId = url.searchParams.get('profile_id') || url.searchParams.get('user_id');
          if (!profileId) {
            return this.sendJson(res, 400, { code: -1, msg: 'Missing profile_id query parameter' });
          }
          const stopped = await browserManager.stopProfile(profileId);
          return this.sendJson(res, 200, {
            code: 0,
            msg: stopped ? 'stopped' : 'not_running',
            data: { profile_id: profileId, stopped },
          });
        }

        // GET /api/v1/browser/active
        if (pathname === '/api/v1/browser/active') {
          const active = browserManager.listRunning();
          return this.sendJson(res, 200, {
            code: 0,
            msg: 'ok',
            data: {
              list: active.map((info) => ({
                profile_id: info.profileId,
                ws: {
                  puppeteer: info.wsEndpoint,
                  selenium: `127.0.0.1:${info.debugPort}`,
                },
                debug_port: info.debugPort,
                pid: info.pid,
                started_at: info.startedAt,
              })),
            },
          });
        }

        return this.sendJson(res, 404, { code: -1, msg: `Unknown endpoint: ${pathname}` });
      } catch (err) {
        return this.sendJson(res, 500, { code: -1, msg: (err as Error).message });
      }
    });

    const listenExclusive = (targetPort: number) =>
      new Promise<void>((resolve, reject) => {
        const onErr = (err: Error) => {
          server.off('listening', onListen);
          reject(err);
        };
        const onListen = () => {
          server.off('error', onErr);
          resolve();
        };
        server.once('error', onErr);
        server.once('listening', onListen);
        server.listen({ port: targetPort, host: '127.0.0.1', exclusive: true });
      });

    let boundPort = this.port;
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        await listenExclusive(boundPort);
        this.port = boundPort;
        break;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === 'EADDRINUSE' && attempt < 19) {
          boundPort += 1;
          continue;
        }
        throw err;
      }
    }

    this.server = server;
    return this.getStatus();
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
}

export const localApiServer = new LocalApiServer();
