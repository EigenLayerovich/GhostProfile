/**
 * Pure TypeScript RFC 6238 TOTP (6-digit, 30s period, HMAC-SHA1)
 * Zero external dependencies — runs identically in Electron Main (Node) and Renderer (Browser).
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function normalizeBase32Secret(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z2-7]/g, '');
}

export function decodeBase32(secret: string): Uint8Array {
  const clean = normalizeBase32Secret(secret);
  if (!clean) return new Uint8Array(0);
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

// Pure JS SHA-1 (RFC 3174) for synchronous TOTP rendering in React without async crypto.subtle jitter
function sha1(data: Uint8Array): Uint8Array {
  const ml = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const msg = new Uint8Array(paddedLen);
  msg.set(data);
  msg[data.length] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(paddedLen - 8, Math.floor(ml / 0x100000000), false);
  view.setUint32(paddedLen - 4, ml >>> 0, false);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 80; i++) {
      const n = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16];
      w[i] = ((n << 1) | (n >>> 31)) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f = 0;
      let k = 0;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = ((((a << 5) | (a >>> 27)) >>> 0) + f + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = ((b << 30) | (b >>> 2)) >>> 0;
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  const out = new Uint8Array(20);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  return out;
}

function hmacSha1(key: Uint8Array, message: Uint8Array): Uint8Array {
  const blockSize = 64;
  let k = key.length > blockSize ? sha1(key) : key;
  const keyPadded = new Uint8Array(blockSize);
  keyPadded.set(k);

  const oKeyPad = new Uint8Array(blockSize);
  const iKeyPad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i++) {
    oKeyPad[i] = keyPadded[i] ^ 0x5c;
    iKeyPad[i] = keyPadded[i] ^ 0x36;
  }

  const inner = new Uint8Array(blockSize + message.length);
  inner.set(iKeyPad);
  inner.set(message, blockSize);
  const innerHash = sha1(inner);

  const outer = new Uint8Array(blockSize + innerHash.length);
  outer.set(oKeyPad);
  outer.set(innerHash, blockSize);
  return sha1(outer);
}

export interface TotpCodeResult {
  code: string;
  remainingSeconds: number;
  periodSeconds: number;
  valid: boolean;
}

/**
 * Generates an RFC 6238 6-digit TOTP code for a Base32 secret (or `otpauth://` URI).
 */
export function generateTotpCode(
  secretOrUri: string,
  nowMs: number = Date.now(),
  periodSeconds = 30,
  digits = 6
): TotpCodeResult {
  let rawSecret = secretOrUri.trim();
  if (rawSecret.toLowerCase().startsWith('otpauth://')) {
    try {
      const u = new URL(rawSecret);
      rawSecret = u.searchParams.get('secret') || '';
    } catch {
      // fall through
    }
  }

  const key = decodeBase32(rawSecret);
  const epochSec = Math.floor(nowMs / 1000);
  const remainingSeconds = periodSeconds - (epochSec % periodSeconds);
  if (key.length === 0) {
    return { code: '------', remainingSeconds, periodSeconds, valid: false };
  }

  const counter = Math.floor(epochSec / periodSeconds);
  const counterBytes = new Uint8Array(8);
  const view = new DataView(counterBytes.buffer);
  view.setUint32(0, Math.floor(counter / 0x100000000), false);
  view.setUint32(4, counter >>> 0, false);

  const digest = hmacSha1(key, counterBytes);
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  const mod = 10 ** digits;
  const code = String(binary % mod).padStart(digits, '0');
  return { code, remainingSeconds, periodSeconds, valid: true };
}
