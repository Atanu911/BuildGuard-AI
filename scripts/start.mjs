import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', 'frontend', 'dist');
const indexFile = path.join(distDir, 'index.html');
const port = Number(process.env.PORT) || 5173;
const host = '0.0.0.0';

const rawApiTarget =
  process.env.BACKEND_URL || process.env.API_URL || process.env.VITE_API_URL || '';
let apiTarget = null;
if (/^https?:\/\//i.test(rawApiTarget)) {
  try {
    apiTarget = new URL(rawApiTarget.replace(/\/+$/, ''));
  } catch {
    apiTarget = null;
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function sendFile(res, filePath, method) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const rel = path.relative(distDir, filePath).replace(/\\/g, '/');
  const cacheControl = rel.startsWith('assets/')
    ? 'public, max-age=31536000, immutable'
    : 'no-cache';

  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
  });

  if (method === 'HEAD') {
    res.end();
    return;
  }

  fs.createReadStream(filePath).pipe(res);
}

function proxyApi(req, res) {
  if (!apiTarget) {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        error: 'Backend service is not configured. Set BACKEND_URL or API_URL to proxy /api requests.',
      })
    );
    return;
  }

  const client = apiTarget.protocol === 'https:' ? https : http;
  const targetPath = `${apiTarget.pathname === '/' ? '' : apiTarget.pathname}${req.url}`;
  const proxyReq = client.request(
    {
      protocol: apiTarget.protocol,
      hostname: apiTarget.hostname,
      port: apiTarget.port || (apiTarget.protocol === 'https:' ? 443 : 80),
      path: targetPath,
      method: req.method,
      headers: {
        ...req.headers,
        host: apiTarget.host,
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    }
    res.end(JSON.stringify({ error: `Upstream backend error: ${err.message}` }));
  });

  req.pipe(proxyReq);
}

if (!fs.existsSync(indexFile)) {
  console.error(`Build output not found at ${indexFile}. Run "npm run build" first.`);
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api' || urlPath.startsWith('/api/')) {
    proxyApi(req, res);
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let decodedPath = '/';
  try {
    decodedPath = decodeURIComponent(urlPath);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const safeRelPath = decodedPath.replace(/^\/+/, '');
  const candidate = path.resolve(distDir, safeRelPath);

  if (candidate.startsWith(distDir + path.sep) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    sendFile(res, candidate, req.method);
    return;
  }

  sendFile(res, indexFile, req.method);
});

server.listen(port, host, () => {
  console.log(`BuildGuard AI frontend server listening on http://${host}:${port}`);
});
