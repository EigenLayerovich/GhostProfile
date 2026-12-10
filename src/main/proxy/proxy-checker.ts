import http from 'node:http';
import https from 'node:https';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';
import type { ProxyCheckResult, ProxyInput } from '@shared/types';
import { buildUpstreamProxyUrl } from './proxy-bridge';

interface GeoLookupResponse {
  ip?: string;
  query?: string;
  country?: string;
  country_name?: string;
  countryCode?: string;
  country_code?: string;
  city?: string;
  timezone?: string | { id?: string };
  lat?: number;
  lon?: number;
  latitude?: number;
  longitude?: number;
  success?: boolean;
  status?: string;
  message?: string;
}

function httpGetJson(
  urlStr: string,
  agent?: http.Agent,
  timeoutMs = 12000
): Promise<{ data: GeoLookupResponse; latencyMs: number }> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const u = new URL(urlStr);
    const lib = u.protocol === 'https:' ? https : http;

    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: u.pathname + u.search,
        method: 'GET',
        agent,
        timeout: timeoutMs,
        headers: {
          'User-Agent': 'GhostProfile/0.1 (ProxyChecker)',
          Accept: 'application/json',
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const latencyMs = Date.now() - start;
          const body = Buffer.concat(chunks).toString('utf8');
          if ((res.statusCode || 500) >= 400) {
            return reject(new Error(`HTTP ${res.statusCode}: ${body.slice(0, 120)}`));
          }
          try {
            const parsed = JSON.parse(body) as GeoLookupResponse;
            resolve({ data: parsed, latencyMs });
          } catch (err) {
            reject(new Error(`Invalid JSON response: ${(err as Error).message}`));
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`Proxy check timed out after ${timeoutMs}ms`));
    });
    req.on('error', reject);
    req.end();
  });
}

function normalizeGeo(raw: GeoLookupResponse): Omit<ProxyCheckResult, 'ok' | 'latencyMs' | 'proxyId' | 'error'> {
  const tz =
    typeof raw.timezone === 'string'
      ? raw.timezone
      : raw.timezone && typeof raw.timezone === 'object'
        ? raw.timezone.id ?? null
        : null;

  return {
    externalIp: raw.ip || raw.query || null,
    country: raw.country_name || raw.country || null,
    countryCode: raw.country_code || raw.countryCode || null,
    city: raw.city || null,
    timezone: tz,
    latitude: typeof raw.latitude === 'number' ? raw.latitude : typeof raw.lat === 'number' ? raw.lat : null,
    longitude: typeof raw.longitude === 'number' ? raw.longitude : typeof raw.lon === 'number' ? raw.lon : null,
  };
}

/**
 * Tests connectivity & latency through a proxy (HTTP/HTTPS/SOCKS5) and resolves
 * external IP, Country, City, Timezone, and Geolocation coordinates.
 */
export async function checkProxyConnectivity(
  proxy: ProxyInput,
  proxyId?: string
): Promise<ProxyCheckResult> {
  const upstreamUrl = buildUpstreamProxyUrl(proxy);
  const agent =
    proxy.protocol === 'socks5'
      ? new SocksProxyAgent(upstreamUrl)
      : new HttpsProxyAgent(upstreamUrl);

  const endpoints = [
    'https://ipwho.is/',
    'http://ip-api.com/json/?fields=status,message,country,countryCode,city,lat,lon,timezone,query',
    'https://ipapi.co/json/',
  ];

  let lastError = 'Unknown proxy error';

  for (const endpoint of endpoints) {
    try {
      const { data, latencyMs } = await httpGetJson(endpoint, agent, 12000);
      if (data.success === false || data.status === 'fail') {
        lastError = data.message || 'Geo lookup provider returned failure';
        continue;
      }
      const geo = normalizeGeo(data);
      if (!geo.externalIp) {
        lastError = 'No IP address returned by lookup endpoint';
        continue;
      }
      return {
        proxyId,
        ok: true,
        latencyMs,
        ...geo,
      };
    } catch (err) {
      lastError = (err as Error).message;
    }
  }

  return {
    proxyId,
    ok: false,
    latencyMs: null,
    externalIp: null,
    country: null,
    countryCode: null,
    city: null,
    timezone: null,
    latitude: null,
    longitude: null,
    error: lastError,
  };
}
