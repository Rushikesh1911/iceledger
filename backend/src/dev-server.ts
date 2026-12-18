import http from 'node:http';
import { getRepository } from './db/store.js';
import { handleApiRequest } from './handlers/service.js';

const PORT = Number(process.env.PORT ?? 4000);
const MAX_BODY_BYTES = 64 * 1024;

// Simple in-memory rate limit for demo safety (120 req/min per IP)
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 120;
const ipBuckets = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const bucket = ipBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    ipBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_MAX_REQUESTS;
}

function resolveCorsOrigin(requestOrigin?: string): string {
  const configured = (process.env.ALLOWED_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (requestOrigin && configured.includes(requestOrigin)) {
    return requestOrigin;
  }
  return configured[0] ?? 'http://localhost:3000';
}

const repo = getRepository();
await repo.ensureSeeded();

const server = http.createServer(async (req, res) => {
  const origin = resolveCorsOrigin(req.headers.origin);
  res.setHeader('access-control-allow-origin', origin);
  res.setHeader('access-control-allow-methods', 'GET,POST,PUT,OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type,authorization');
  res.setHeader('vary', 'Origin');
  res.setHeader('content-type', 'application/json');
  res.setHeader('x-content-type-options', 'nosniff');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const clientIp = req.socket.remoteAddress ?? 'local';
  if (isRateLimited(clientIp)) {
    res.writeHead(429);
    res.end(
      JSON.stringify({
        ok: false,
        error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' },
      })
    );
    return;
  }

  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? `localhost:${PORT}`}`);

  let rawBody = '';
  let byteLength = 0;
  let aborted = false;

  for await (const chunk of req) {
    byteLength += Buffer.byteLength(chunk);
    if (byteLength > MAX_BODY_BYTES) {
      aborted = true;
      break;
    }
    rawBody += chunk.toString('utf8');
  }

  if (aborted) {
    res.writeHead(413);
    res.end(
      JSON.stringify({
        ok: false,
        error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body exceeds 64 KB limit.' },
      })
    );
    return;
  }

  try {
    const result = await handleApiRequest({
      method: req.method ?? 'GET',
      path: url.pathname,
      rawBody,
      repo,
    });
    res.writeHead(result.statusCode);
    res.end(JSON.stringify(result.body));
  } catch (err) {
    console.error('[dev-server] error:', err);
    res.writeHead(500);
    res.end(
      JSON.stringify({
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
      })
    );
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(
    JSON.stringify({
      level: 'INFO',
      event: 'dev_server_started',
      url: `http://localhost:${PORT}`,
      storageMode: repo.mode,
      note: 'Local wrapper around IceLedger Lambda handlers (SYNTHETIC DEMO DATA)',
    })
  );
});
