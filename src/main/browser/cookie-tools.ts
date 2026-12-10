import { loadEncryptedCookies, saveEncryptedCookies } from '../db/profiles-repo';
import { browserManager } from './browser-launcher';

export interface NormalizedCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
}

function normalizeSameSite(raw: unknown): 'Strict' | 'Lax' | 'None' | undefined {
  const s = String(raw || '').toLowerCase();
  if (s === 'strict') return 'Strict';
  if (s === 'lax') return 'Lax';
  if (s === 'none' || s === 'no_restriction') return 'None';
  return undefined;
}

/**
 * Parses cookies from either:
 * 1) JSON array (Cookie-Editor, EditThisCookie, AdsPower, Puppeteer/Playwright exports)
 * 2) Netscape HTTP Cookie File format (`domain\tflag\tpath\tsecure\texpiration\tname\tvalue`)
 */
export function parseCookiesText(rawText: string): NormalizedCookie[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as unknown;
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray((parsed as { cookies?: unknown[] }).cookies)
        ? (parsed as { cookies: unknown[] }).cookies
        : [];

    const out: NormalizedCookie[] = [];
    for (const item of arr) {
      const c = item as Record<string, unknown>;
      const name = String(c.name || '').trim();
      const domain = String(c.domain || '').trim();
      if (!name || !domain) continue;
      const exp =
        typeof c.expires === 'number'
          ? c.expires
          : typeof c.expirationDate === 'number'
            ? c.expirationDate
            : undefined;
      out.push({
        name,
        value: String(c.value ?? ''),
        domain,
        path: String(c.path || '/'),
        expires: exp && exp > 0 ? exp : undefined,
        httpOnly: Boolean(c.httpOnly),
        secure: Boolean(c.secure),
        sameSite: normalizeSameSite(c.sameSite),
      });
    }
    return out;
  }

  // Netscape cookies.txt format
  const out: NormalizedCookie[] = [];
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || (line.startsWith('#') && !line.startsWith('#HttpOnly_'))) continue;
    const httpOnly = line.startsWith('#HttpOnly_');
    const clean = httpOnly ? line.slice('#HttpOnly_'.length) : line;
    const parts = clean.split('\t');
    if (parts.length < 7) continue;
    const [domain, , cookiePath, secureStr, expStr, name, ...valParts] = parts;
    const exp = Number(expStr);
    out.push({
      name: name.trim(),
      value: valParts.join('\t'),
      domain: domain.trim(),
      path: cookiePath.trim() || '/',
      expires: Number.isFinite(exp) && exp > 0 ? exp : undefined,
      httpOnly,
      secure: secureStr.toUpperCase() === 'TRUE',
    });
  }
  return out;
}

export function formatCookiesAsNetscape(cookies: NormalizedCookie[]): string {
  const lines = [
    '# Netscape HTTP Cookie File',
    '# Exported by GhostProfile',
    '',
  ];
  for (const c of cookies) {
    const prefix = c.httpOnly ? '#HttpOnly_' : '';
    const includeSubdomains = c.domain.startsWith('.') ? 'TRUE' : 'FALSE';
    const secure = c.secure ? 'TRUE' : 'FALSE';
    const expires = c.expires ? Math.floor(c.expires) : 0;
    lines.push(
      `${prefix}${c.domain}\t${includeSubdomains}\t${c.path || '/'}\t${secure}\t${expires}\t${c.name}\t${c.value}`
    );
  }
  return lines.join('\n');
}

export async function importCookiesForProfile(
  profileId: string,
  rawText: string
): Promise<{ imported: number }> {
  const parsed = parseCookiesText(rawText);
  if (parsed.length === 0) {
    throw new Error('No valid cookies found. Paste a JSON cookie array or Netscape cookies.txt text.');
  }

  // Merge with existing encrypted vault
  const existing = (loadEncryptedCookies(profileId) as NormalizedCookie[] | null) ?? [];
  const mergedMap = new Map<string, NormalizedCookie>();
  for (const c of existing) {
    mergedMap.set(`${c.domain}|${c.path}|${c.name}`, c);
  }
  for (const c of parsed) {
    mergedMap.set(`${c.domain}|${c.path}|${c.name}`, c);
  }
  const merged = Array.from(mergedMap.values());
  saveEncryptedCookies(profileId, merged);

  // If the profile is currently open with CDP, inject live right away!
  const session = browserManager.getSession(profileId);
  if (session?.browser) {
    try {
      const pages = await session.browser.pages();
      if (pages.length > 0) {
        const cdp = await pages[0].createCDPSession();
        await cdp.send('Network.setCookies', { cookies: parsed as never[] });
        await cdp.detach().catch(() => {});
      }
    } catch {}
  }

  return { imported: parsed.length };
}

export async function exportCookiesForProfile(
  profileId: string,
  format: 'json' | 'netscape'
): Promise<{ content: string; count: number }> {
  let cookies: NormalizedCookie[] = [];

  // Pull live cookies if the browser is currently running via CDP
  const session = browserManager.getSession(profileId);
  if (session?.browser) {
    try {
      const pages = await session.browser.pages();
      if (pages.length > 0) {
        const cdp = await pages[0].createCDPSession();
        const res = (await cdp.send('Network.getAllCookies')) as { cookies?: NormalizedCookie[] };
        await cdp.detach().catch(() => {});
        if (Array.isArray(res.cookies) && res.cookies.length > 0) {
          cookies = res.cookies;
          saveEncryptedCookies(profileId, cookies);
        }
      }
    } catch {}
  }

  if (cookies.length === 0) {
    cookies = ((loadEncryptedCookies(profileId) as NormalizedCookie[] | null) ?? []);
  }

  const content =
    format === 'netscape'
      ? formatCookiesAsNetscape(cookies)
      : JSON.stringify(cookies, null, 2);

  return { content, count: cookies.length };
}
