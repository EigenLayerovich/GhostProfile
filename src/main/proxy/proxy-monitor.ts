import { EventEmitter } from 'node:events';
import type { ProxyCheckResult, ProxyHealthAlert } from '@shared/types';
import { getProxyById, listProxies, saveProxyCheckResult } from '../db/proxies-repo';
import { getSettings } from '../db/settings-repo';
import { checkProxyConnectivity } from './proxy-checker';

/**
 * Triggers a proxy's HTTP/HTTPS IP rotation link (common on 4G/5G mobile proxies),
 * pauses briefly for the carrier reconnect, and re-verifies the new exit IP/geo.
 */
export async function rotateProxyIp(
  proxyId: string
): Promise<{ rotated: boolean; responseStatus: number; check: ProxyCheckResult }> {
  const proxy = getProxyById(proxyId);
  if (!proxy) throw new Error(`Proxy not found: ${proxyId}`);
  if (!proxy.rotationUrl?.trim()) {
    throw new Error('This proxy does not have an IP Rotation URL configured.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(proxy.rotationUrl.trim());
  } catch {
    throw new Error('Invalid Proxy Rotation URL.');
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('Rotation URL must use http:// or https://');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let responseStatus = 0;
  try {
    const res = await fetch(parsedUrl.toString(), {
      method: 'GET',
      signal: controller.signal,
    });
    responseStatus = res.status;
    if (!res.ok) {
      throw new Error(`Rotation endpoint returned HTTP ${res.status}`);
    }
  } finally {
    clearTimeout(timer);
  }

  // Wait briefly for carrier modem to re-establish data session before checking exit IP
  await new Promise((r) => setTimeout(r, 1200));

  const check = await checkProxyConnectivity({
    protocol: proxy.protocol,
    host: proxy.host,
    port: proxy.port,
    username: proxy.username,
    password: proxy.password,
  });
  check.proxyId = proxyId;
  saveProxyCheckResult(proxyId, check);

  return {
    rotated: responseStatus >= 200 && responseStatus < 400,
    responseStatus,
    check,
  };
}

/**
 * Optional background Proxy Health & Expiry Monitor.
 * Runs every `proxyHealthCheckIntervalMin` minutes when enabled (> 0) and alerts UI
 * if any proxy goes offline or passes its expiration date.
 */
class ProxyHealthMonitor extends EventEmitter {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  configure(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const intervalMin = getSettings().proxyHealthCheckIntervalMin;
    if (!intervalMin || intervalMin <= 0) return;

    const ms = Math.max(1, intervalMin) * 60 * 1000;
    this.timer = setInterval(() => {
      void this.runPass();
    }, ms);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async runPass(): Promise<ProxyHealthAlert[]> {
    if (this.running) return [];
    this.running = true;
    const alerts: ProxyHealthAlert[] = [];
    try {
      const proxies = listProxies();
      const now = Date.now();
      for (const p of proxies) {
        if (p.expiresAt && new Date(p.expiresAt).getTime() < now) {
          const alert: ProxyHealthAlert = {
            proxyId: p.id,
            proxyName: p.name,
            host: p.host,
            port: p.port,
            error: `Proxy expired on ${new Date(p.expiresAt).toLocaleDateString()}`,
            timestamp: new Date().toISOString(),
          };
          alerts.push(alert);
          this.emit('alert', alert);
          continue;
        }

        const res = await checkProxyConnectivity({
          protocol: p.protocol,
          host: p.host,
          port: p.port,
          username: p.username,
          password: p.password,
        });
        saveProxyCheckResult(p.id, res);
        if (!res.ok) {
          const alert: ProxyHealthAlert = {
            proxyId: p.id,
            proxyName: p.name,
            host: p.host,
            port: p.port,
            error: res.error || 'Proxy unreachable',
            timestamp: new Date().toISOString(),
          };
          alerts.push(alert);
          this.emit('alert', alert);
        }
      }
    } finally {
      this.running = false;
    }
    return alerts;
  }
}

export const proxyHealthMonitor = new ProxyHealthMonitor();
