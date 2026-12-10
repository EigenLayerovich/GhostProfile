import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/**
 * Generates a crisp 256x256 GhostProfile PNG icon and wraps it into a valid
 * Windows .ico (PNG-in-ICO format, supported natively by Windows Vista–11 & Electron).
 */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createGhostIconPng(size = 256) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const cornerR = size * 0.22;

  function insideRoundedRect(x, y, pad, r) {
    const left = pad;
    const right = size - pad;
    const top = pad;
    const bottom = size - pad;
    if (x < left || x > right || y < top || y > bottom) return false;
    const dx = Math.max(left + r - x, 0, x - (right - r));
    const dy = Math.max(top + r - y, 0, y - (bottom - r));
    return dx * dx + dy * dy <= r * r;
  }

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter: None

    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;

      if (!insideRoundedRect(x, y, size * 0.04, cornerR)) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Indigo -> Violet diagonal gradient background
      const t = (x + y) / (2 * size);
      let r = Math.round(79 + t * (124 - 79));
      let g = Math.round(70 + t * (58 - 70));
      let b = Math.round(229 + t * (237 - 229));
      let a = 255;

      // Subtle dark inner border glow
      if (!insideRoundedRect(x, y, size * 0.075, cornerR * 0.85)) {
        r = Math.min(255, r + 28);
        g = Math.min(255, g + 28);
        b = Math.min(255, b + 20);
      }

      // Draw crisp white Ghost silhouette centered
      const nx = (x - cx) / (size * 0.30);
      const ny = (y - cy) / (size * 0.32);

      // Head dome (upper circle) + body + 3 scalloped waves at bottom
      const inDome = ny <= 0 && nx * nx + (ny + 0.12) * (ny + 0.12) <= 0.88 * 0.88;
      const waveY = 0.72 + 0.12 * Math.cos(nx * Math.PI * 3.0);
      const inBody = ny > -0.12 && Math.abs(nx) <= 0.88 && ny <= waveY;

      if (inDome || inBody) {
        // Two dark eyes
        const leftEye = Math.hypot(nx + 0.30, ny + 0.14) < 0.145;
        const rightEye = Math.hypot(nx - 0.30, ny + 0.14) < 0.145;
        if (leftEye || rightEye) {
          r = 15;
          g = 23;
          b = 42;
        } else {
          r = 248;
          g = 250;
          b = 252;
        }
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function wrapPngAsIco(pngBuffers) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(count, 4);

  const entries = [];
  let offset = 6 + count * 16;

  for (const { size, buf } of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += buf.length;
  }

  return Buffer.concat([header, ...entries, ...pngBuffers.map((p) => p.buf)]);
}

const buildDir = path.resolve(process.cwd(), 'build');
fs.mkdirSync(buildDir, { recursive: true });

const png256 = createGhostIconPng(256);
const png64 = createGhostIconPng(64);
const png32 = createGhostIconPng(32);

fs.writeFileSync(path.join(buildDir, 'icon.png'), png256);
fs.writeFileSync(
  path.join(buildDir, 'icon.ico'),
  wrapPngAsIco([
    { size: 256, buf: png256 },
    { size: 64, buf: png64 },
    { size: 32, buf: png32 },
  ])
);

console.log('[generate-icon] Created build/icon.png and build/icon.ico');
