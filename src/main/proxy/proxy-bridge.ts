import http from 'node:http';
import net from 'node:net';
import * as proxyChain from 'proxy-chain';
import { SocksProxyAgent } from 'socks-proxy-agent';
import type { ProxyProtocol, ProxyRecord } from '@shared/types';

export interface ActiveProxyBridge {
  localUrl: string;
  close: () => Promise<void>;
}

/**
 * Formats an upstream proxy URL with URL-encoded credentials if present.
 */
export function buildUpstreamProxyUrl(proxy: {
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string;
  password?: string;
}): string {
  const auth =
    proxy.username || proxy.password
      ? `${encodeURIComponent(proxy.username || '')}:${encodeURIComponent(proxy.password || '')}@`
      : '';
  return `${proxy.protocol}://${auth}${proxy.host}:${proxy.port}`;
}

/**
 * Performs an RFC 1928 / RFC 1929 SOCKS5 TCP CONNECT tunnel to targetHost:targetPort.
 */
function openSocks5Tunnel(
  proxyHost: string,
  proxyPort: number,
  username: string,
  password: string,
  targetHost: string,
  targetPort: number
): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: proxyHost, port: proxyPort });
    socket.setTimeout(15000);

    const onError = (err: Error) => {
      socket.destroy();
      reject(err);
    };
    socket.once('error', onError);
    socket.once('timeout', () => onError(new Error('SOCKS5 proxy connection timed out')));

    const hasAuth = Boolean(username || password);

    socket.once('connect', () => {
      // Greeting: VER=5, NMETHODS, METHODS (0x00 no auth, 0x02 user/pass)
      const methods = hasAuth ? [0x00, 0x02] : [0x00];
      socket.write(Buffer.from([0x05, methods.length, ...methods]));

      let stage: 'greeting' | 'auth' | 'connect' = 'greeting';
      let buf = Buffer.alloc(0);

      const sendConnectRequest = () => {
        stage = 'connect';
        const hostBuf = Buffer.from(targetHost, 'utf8');
        const req = Buffer.alloc(4 + 1 + hostBuf.length + 2);
        req[0] = 0x05; // VER
        req[1] = 0x01; // CMD = CONNECT
        req[2] = 0x00; // RSV
        req[3] = 0x03; // ATYP = DOMAINNAME
        req[4] = hostBuf.length;
        hostBuf.copy(req, 5);
        req.writeUInt16BE(targetPort, 5 + hostBuf.length);
        socket.write(req);
      };

      const onData = (chunk: Buffer) => {
        buf = Buffer.concat([buf, chunk]);

        if (stage === 'greeting' && buf.length >= 2) {
          const ver = buf[0];
          const method = buf[1];
          buf = buf.subarray(2);
          if (ver !== 0x05 || method === 0xff) {
            socket.off('data', onData);
            return onError(new Error('SOCKS5 server rejected authentication methods'));
          }
          if (method === 0x02) {
            stage = 'auth';
            const uBuf = Buffer.from(username, 'utf8');
            const pBuf = Buffer.from(password, 'utf8');
            const authReq = Buffer.concat([
              Buffer.from([0x01, uBuf.length]),
              uBuf,
              Buffer.from([pBuf.length]),
              pBuf,
            ]);
            socket.write(authReq);
          } else {
            sendConnectRequest();
          }
        }

        if (stage === 'auth' && buf.length >= 2) {
          const status = buf[1];
          buf = buf.subarray(2);
          if (status !== 0x00) {
            socket.off('data', onData);
            return onError(new Error('SOCKS5 authentication failed'));
          }
          sendConnectRequest();
        }

        if (stage === 'connect' && buf.length >= 4) {
          const rep = buf[1];
          const atyp = buf[3];
          let needed = 4;
          if (atyp === 0x01) needed += 4 + 2;
          else if (atyp === 0x03) {
            if (buf.length < 5) return;
            needed += 1 + buf[4] + 2;
          } else if (atyp === 0x04) needed += 16 + 2;

          if (buf.length < needed) return;
          socket.off('data', onData);
          socket.off('error', onError);
          socket.setTimeout(0);

          if (rep !== 0x00) {
            socket.destroy();
            return reject(new Error(`SOCKS5 CONNECT failed with code 0x${rep.toString(16)}`));
          }
          resolve(socket);
        }
      };

      socket.on('data', onData);
    });
  });
}

/**
 * Starts a local unauthenticated HTTP proxy on 127.0.0.1 that tunnels
 * both HTTP requests and HTTPS CONNECT tunnels through an authenticated SOCKS5 proxy.
 */
async function createSocks5LocalBridge(proxy: ProxyRecord): Promise<ActiveProxyBridge> {
  const upstreamUrl = buildUpstreamProxyUrl(proxy);
  const agent = new SocksProxyAgent(upstreamUrl);

  const server = http.createServer((clientReq, clientRes) => {
    try {
      const targetUrl = new URL(clientReq.url || '/');
      const reqHeaders = { ...clientReq.headers };
      delete reqHeaders['proxy-connection'];
      delete reqHeaders['proxy-authorization'];

      const upstreamReq = http.request(
        {
          hostname: targetUrl.hostname,
          port: targetUrl.port || 80,
          path: targetUrl.pathname + targetUrl.search,
          method: clientReq.method,
          headers: reqHeaders,
          agent,
        },
        (upstreamRes) => {
          clientRes.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
          upstreamRes.pipe(clientRes);
        }
      );

      upstreamReq.on('error', (err) => {
        if (!clientRes.headersSent) {
          clientRes.writeHead(502, { 'Content-Type': 'text/plain' });
        }
        clientRes.end(`Proxy bridge error: ${err.message}`);
      });

      clientReq.pipe(upstreamReq);
    } catch (err) {
      clientRes.writeHead(400, { 'Content-Type': 'text/plain' });
      clientRes.end(`Invalid proxy request: ${(err as Error).message}`);
    }
  });

  server.on('connect', async (req, clientSocket, head) => {
    const [host, portStr] = (req.url || '').split(':');
    const port = Number(portStr) || 443;
    try {
      const upstreamSocket = await openSocks5Tunnel(
        proxy.host,
        proxy.port,
        proxy.username,
        proxy.password,
        host,
        port
      );
      clientSocket.write('HTTP/1.1 200 Connection Established\r\nProxy-Agent: GhostProfile\r\n\r\n');
      if (head && head.length > 0) {
        upstreamSocket.write(head);
      }
      upstreamSocket.pipe(clientSocket);
      clientSocket.pipe(upstreamSocket);

      const cleanup = () => {
        upstreamSocket.destroy();
        clientSocket.destroy();
      };
      upstreamSocket.on('error', cleanup);
      clientSocket.on('error', cleanup);
    } catch (err) {
      clientSocket.write(`HTTP/1.1 502 Bad Gateway\r\n\r\n${(err as Error).message}`);
      clientSocket.destroy();
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const localPort = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    localUrl: `http://127.0.0.1:${localPort}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

/**
 * Creates an isolated local unauthenticated proxy bridge for Chromium (`--proxy-server=http://127.0.0.1:...`).
 * Uses `proxy-chain` for HTTP/HTTPS proxies and our RFC1928/1929 SOCKS5 bridge for SOCKS5 proxies.
 */
export async function createLocalProxyBridge(proxy: ProxyRecord): Promise<ActiveProxyBridge> {
  // Unauthenticated HTTP or SOCKS5 can still go through bridge for uniform lifecycle/metrics,
  // and authenticated proxies MUST go through the bridge to avoid Chromium's native auth prompt.
  if (proxy.protocol === 'socks5') {
    return createSocks5LocalBridge(proxy);
  }

  const upstreamUrl = buildUpstreamProxyUrl(proxy);
  const anonymizedUrl = await proxyChain.anonymizeProxy(upstreamUrl);

  return {
    localUrl: anonymizedUrl,
    close: async () => {
      await proxyChain.closeAnonymizedProxy(anonymizedUrl, true);
    },
  };
}
