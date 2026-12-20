'use strict';
/* Anidone proxy (Render uchun). Hech qanday paket kerak emas, Node 18+.
   Mini ilova so'rovlarini SillyDev'dagi botga uzatadi.
   Ishga tushirish:  BOT_URL=http://87.106.100.187:6752 node proxy.js */
const http = require('http');

const BOT_URL = (process.env.BOT_URL || '').replace(/\/+$/, '');
const PORT = +process.env.PORT || 3000;
if (!BOT_URL) { console.error('BOT_URL berilmagan (masalan http://87.106.100.187:6752)'); process.exit(1); }
const target = new URL(BOT_URL);

const PASS_REQ = ['range', 'accept', 'user-agent', 'if-range'];
const PASS_RES = ['content-type', 'content-length', 'content-range', 'accept-ranges',
  'cache-control', 'access-control-allow-origin', 'content-disposition'];
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'
};
const json = (res, code, obj) => {
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, CORS));
  res.end(JSON.stringify(obj));
};

http.createServer((req, res) => {
  const path = req.url.split('?')[0];

  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  // Til/sifat sozlamalari botda saqlanmaydi, ilova xato ko'rmasligi uchun "ok" qaytaramiz.
  if (path === '/settings') { req.resume(); return json(res, 200, { ok: true }); }
  if (req.method !== 'GET' && req.method !== 'HEAD') { req.resume(); return json(res, 405, { error: 'method' }); }

  const headers = {};
  for (const k of PASS_REQ) if (req.headers[k]) headers[k] = req.headers[k];

  const up = http.request({
    hostname: target.hostname, port: target.port || 80,
    path: req.url, method: req.method, headers, timeout: 90000
  }, r => {
    const out = {};
    for (const k of PASS_RES) if (r.headers[k]) out[k] = r.headers[k];
    res.writeHead(r.statusCode, out);
    r.pipe(res);
    r.on('error', () => res.destroy());
  });
  up.on('timeout', () => up.destroy(new Error('timeout')));
  up.on('error', e => {
    console.log('PROXY XATO', path, e.message);
    if (res.headersSent) return res.destroy();
    json(res, 502, { error: 'bot_unreachable' });
  });
  res.on('close', () => up.destroy());
  up.end();
}).listen(PORT, () => console.log(`Anidone proxy :${PORT} -> ${BOT_URL}`));
