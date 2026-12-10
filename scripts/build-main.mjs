import * as esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const commonConfig = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: true,
  external: [
    'electron',
    'electron-updater',
    'better-sqlite3',
    'puppeteer-core',
    'proxy-chain',
    'socks-proxy-agent',
    'https-proxy-agent',
  ],
  alias: {
    '@shared': path.resolve(rootDir, 'src/shared'),
  },
};

await esbuild.build({
  ...commonConfig,
  entryPoints: [path.resolve(rootDir, 'src/main/index.ts')],
  outfile: path.resolve(rootDir, 'dist/main/index.cjs'),
});

await esbuild.build({
  ...commonConfig,
  entryPoints: [path.resolve(rootDir, 'src/main/preload.ts')],
  outfile: path.resolve(rootDir, 'dist/main/preload.cjs'),
});

await esbuild.build({
  ...commonConfig,
  entryPoints: [path.resolve(rootDir, 'server/index.ts')],
  outfile: path.resolve(rootDir, 'dist/server/index.cjs'),
});

console.log('[build-main] Built dist/main/index.cjs, dist/main/preload.cjs, and dist/server/index.cjs');
