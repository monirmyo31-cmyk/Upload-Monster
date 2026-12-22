// Upload Monster server.
// 1) Serves the app (the folder one level up) at http://localhost:8080
// 2) POST /api/read-photos: sends a car's photos to the photo reader and returns what it can see
//    (make, model, year range, trim clues, colors, interior, VIN, odometer...).
//
// Credentials: put ANTHROPIC_API_KEY=... in a file named .env next to this file,
// or set it as an environment variable. The key never goes to phones or browsers.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = process.env.UM_ENV_FILE || path.join(here, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
export const MODEL = process.env.UM_MODEL || 'claude-opus-5-5';


import { readPhotos as readWith, researchCar as researchWith, DEFAULT_MODEL, SCHEMA } from '../js/photo-reader.mjs';
export { SCHEMA };
let client = null;
const getClient = () => (client ||= new Anthropic());
export const readPhotos = (input, opts = {}) => readWith(opts.client || getClient(), input, { model: opts.model || MODEL });
export const researchCar = (input, opts = {}) => researchWith(opts.client || getClient(), input, { model: opts.model || MODEL });

// ---------- tiny web server ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };

function sendJson(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

async function handleRead(req, res, opts) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 40 * 1024 * 1024) return sendJson(res, 413, { error: 'Too many or too large photos.' });
  }
  let input;
  try { input = JSON.parse(body); } catch { return sendJson(res, 400, { error: 'Bad request.' }); }
  if (!opts.research && (!Array.isArray(input.images) || !input.images.length)) return sendJson(res, 400, { error: 'No photos were sent.' });
  if (opts.research && !(input.car && input.car.make)) return sendJson(res, 400, { error: 'No car to research.' });
  try {
    sendJson(res, 200, opts.research ? await researchCar(input, opts) : await readPhotos(input, opts));
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return sendJson(res, 401, { error: 'The photo reading key is missing or wrong. Add ANTHROPIC_API_KEY to server/.env and restart.' });
    if (err instanceof Anthropic.RateLimitError) return sendJson(res, 429, { error: 'Too many photo reads at once. Wait a minute and try again.' });
    if (err instanceof Anthropic.APIConnectionError) return sendJson(res, 502, { error: 'Could not reach the photo reader. Check the internet connection.' });
    if (err instanceof Anthropic.APIStatusError) return sendJson(res, 502, { error: `The photo reader returned an error (${err.status}).` });
    if (err && err.message && /credential|api key|apiKey|authToken/i.test(err.message)) return sendJson(res, 401, { error: 'No photo reading key set. Add ANTHROPIC_API_KEY to server/.env and restart.' });
    console.error(err);
    return sendJson(res, err.status || 500, { error: err.message || 'Photo reading failed.' });
  }
}

export function start({ port = Number(process.env.PORT) || 8080, root = path.join(here, '..'), host = '0.0.0.0', ...opts } = {}) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/status') return sendJson(res, 200, { ai: true, model: opts.model || MODEL });
    if (url.pathname === '/api/read-photos' && req.method === 'POST') return handleRead(req, res, opts);
    if (url.pathname === '/api/research' && req.method === 'POST') return handleRead(req, res, Object.assign({}, opts, { research: true }));
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(root, p));
    if (!file.startsWith(path.normalize(root)) || file.includes(`${path.sep}server${path.sep}`) || file.includes(`${path.sep}node_modules${path.sep}`)) {
      res.writeHead(404); return res.end('Not found');
    }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise(resolve => server.listen(port, host, () => resolve(server)));
}

// Run directly: node server.mjs
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const s = await start();
  const port = s.address().port;
  console.log(`Upload Monster is running: open http://localhost:${port}`);
  console.log(`Photo reading uses ${MODEL}. ${process.env.ANTHROPIC_API_KEY ? 'API key found.' : 'No ANTHROPIC_API_KEY yet: add it to server/.env to turn on photo reading.'}`);
}
