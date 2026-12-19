'use strict';
/* Anidone server — Premium, obuna tekshiruvi, Click / Payme / Telegram Stars, stream.
   Node 18+ kerak, tashqi paket kerak EMAS:  node server.js
   Sozlamalar muhit o'zgaruvchilari orqali (README.md ga qarang). */
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const E = process.env;

const PORT = +E.PORT || 3000;
const BOT_TOKEN = E.BOT_TOKEN || '';
const BOT_USERNAME = E.BOT_USERNAME || 'Anidone_uz_bot';
const ORIGIN = E.WEBAPP_ORIGIN || '*';                 // mini ilova joylashgan sayt, masalan https://anidone.github.io
const DATA_FILE = E.DATA_FILE || './data.json';
const ANIME_JSON = E.ANIME_JSON || './anime.json';
const MEDIA_DIR = E.MEDIA_DIR || './media';            // media/<anime_kodi>/<qism>.mp4  yoki  <qism>_720p.mp4
const CHANNELS = (E.CHANNELS || '').split(',').map(s => s.trim()).filter(Boolean).map(s => {
  const [name, chat, url] = s.split('|');               // "Anidone Rasmiy|@anidone|https://t.me/anidone"
  return { name, chat, url: url || `https://t.me/${String(chat).replace('@', '')}` };
});
/* Tariflar — ilovadagi PLANS bilan bir xil bo'lsin */
const PLANS = {
  m1: { days: 30,  stars: 25,  som: 4999 },
  m3: { days: 90,  stars: 65,  som: 12999 },
  y1: { days: 365, stars: 220, som: 44999 }
};

/* ================= Ma'lumotlar bazasi (oddiy JSON fayl) ================= */
let DB = { users: {}, orders: {}, payme: {} };
try { DB = Object.assign(DB, JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))); } catch (e) {}
let dirty = false;
const save = () => { dirty = true; };
function flush() {
  if (!dirty) return; dirty = false;
  try { fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(DB)); fs.renameSync(DATA_FILE + '.tmp', DATA_FILE); } catch (e) { console.error('save', e.message); }
}
setInterval(flush, 1500);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flush(); process.exit(0); });

const getUser = id => DB.users[id] || (DB.users[id] = {});
const isPremium = u => !!u && (u.until || 0) > Date.now();

async function tg(method, body) {
  if (!BOT_TOKEN) return { ok: false, description: 'BOT_TOKEN yo\'q' };
  try {
    const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {})
    });
    return await r.json();
  } catch (e) { return { ok: false, description: e.message }; }
}

function grant(uid, planId, note) {
  const p = PLANS[planId]; if (!p) return;
  const u = getUser(uid);
  u.until = Math.max(Date.now(), u.until || 0) + p.days * 864e5;
  save();
  console.log(`[premium] ${uid} +${p.days}k (${planId}) ${note || ''}`);
  tg('sendMessage', { chat_id: uid, text: `👑 Premium faollashtirildi! ${new Date(u.until).toLocaleDateString('ru-RU')} gacha.` });
}

/* ================= Telegram initData tekshiruvi ================= */
function verifyInit(d) {
  if (!BOT_TOKEN || !d) return null;
  const p = new URLSearchParams(d), hash = p.get('hash');
  if (!hash) return null;
  p.delete('hash');
  const str = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const h = crypto.createHmac('sha256', secret).update(str).digest('hex');
  const a = Buffer.from(h), b = Buffer.from(hash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Date.now() / 1000 - (+p.get('auth_date') || 0) > 86400) return null;
  try { return JSON.parse(p.get('user')); } catch (e) { return null; }
}

/* ================= Kanal a'zoligi ================= */
const memCache = new Map();
async function isMember(uid) {
  if (!CHANNELS.length) return true;
  for (const ch of CHANNELS) {
    const key = uid + ':' + ch.chat, c = memCache.get(key);
    let ok;
    if (c && Date.now() - c.t < 60000) ok = c.ok;
    else {
      const r = await tg('getChatMember', { chat_id: ch.chat, user_id: uid });
      const st = r.ok && r.result && r.result.status;
      ok = ['creator', 'administrator', 'member'].includes(st) || (st === 'restricted' && r.result.is_member);
      memCache.set(key, { ok, t: Date.now() });
    }
    if (!ok) return false;
  }
  return true;
}

/* ================= anime.json ================= */
let animeCache = { t: 0, m: 0, list: [] };
function findAnime(id) {
  try {
    const st = fs.statSync(ANIME_JSON);
    if (st.mtimeMs !== animeCache.m) animeCache = { m: st.mtimeMs, list: JSON.parse(fs.readFileSync(ANIME_JSON, 'utf8')) };
  } catch (e) { return null; }
  return animeCache.list.find(x => String(x.id) === String(id)) || null;
}
const animePremium = a => !!a && (!!a.premium || (a.tags || []).includes('Premium'));

/* ================= HTTP yordamchilar ================= */
function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', ORIGIN);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
}
const send = (res, code, obj) => { cors(res); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
function body(req) {
  return new Promise(resolve => {
    let b = ''; req.on('data', c => { b += c; if (b.length > 1e6) req.destroy(); });
    req.on('end', () => resolve(b)); req.on('error', () => resolve(''));
  });
}
const md5 = s => crypto.createHash('md5').update(s).digest('hex');

/* ================= /check ================= */
async function handleCheck(res, q) {
  const user = verifyInit(q.get('d'));
  if (!user) return send(res, 401, { error: 'auth' });
  const u = getUser(user.id), prem = isPremium(u);
  const ok = prem || await isMember(user.id);
  send(res, 200, { ok, premium: prem, until: prem ? new Date(u.until).toISOString() : null,
    channels: CHANNELS.map(({ name, url }) => ({ name, url })) });
}

/* ================= /settings ================= */
async function handleSettings(req, res) {
  let j; try { j = JSON.parse(await body(req)); } catch (e) { return send(res, 400, { error: 'json' }); }
  const user = verifyInit(j.d);
  if (!user) return send(res, 401, { error: 'auth' });
  const u = getUser(user.id);
  if (['uz', 'en', 'ru'].includes(j.lang)) u.lang = j.lang;
  if (['auto', '360p', '480p', '720p', '1080p'].includes(j.q)) u.q = j.q;
  u.n_eps = !!j.n_eps; u.n_news = !!j.n_news;
  save(); send(res, 200, { ok: true });
}

/* ================= /invoice ================= */
async function handleInvoice(res, q) {
  const user = verifyInit(q.get('d'));
  if (!user) return send(res, 401, { error: 'auth' });
  const planId = q.get('plan'), method = q.get('method') || 'som', p = PLANS[planId];
  if (!p) return send(res, 400, { error: 'plan' });
  const orderId = crypto.randomBytes(6).toString('hex');
  DB.orders[orderId] = { uid: user.id, plan: planId, method, som: p.som, state: 0, created: Date.now() };
  save();
  const back = `https://t.me/${BOT_USERNAME}`;

  if (method === 'stars') {
    const r = await tg('createInvoiceLink', {
      title: 'Anidone Premium', description: `Premium — ${p.days} kun`,
      payload: `${user.id}:${planId}:${orderId}`, currency: 'XTR',
      prices: [{ label: 'Premium', amount: p.stars }]
    });
    if (!r.ok) return send(res, 502, { error: r.description });
    return send(res, 200, { type: 'invoice', url: r.result });
  }
  if (method === 'click') {
    if (!E.CLICK_SERVICE_ID || !E.CLICK_MERCHANT_ID) return send(res, 501, { error: 'click sozlanmagan' });
    const url = `https://my.click.uz/services/pay?service_id=${E.CLICK_SERVICE_ID}&merchant_id=${E.CLICK_MERCHANT_ID}` +
      `&amount=${p.som}.00&transaction_param=${orderId}&return_url=${encodeURIComponent(back)}`;
    return send(res, 200, { type: 'link', url });
  }
  if (method === 'payme') {
    if (!E.PAYME_MERCHANT_ID) return send(res, 501, { error: 'payme sozlanmagan' });
    const raw = `m=${E.PAYME_MERCHANT_ID};ac.order_id=${orderId};a=${p.som * 100};c=${back};l=uz`;
    return send(res, 200, { type: 'link', url: 'https://checkout.paycom.uz/' + Buffer.from(raw).toString('base64') });
  }
  send(res, 400, { error: 'method' });
}

/* ================= Click (Shop API: prepare / complete) ================= */
async function handleClick(req, res) {
  const p = Object.fromEntries(new URLSearchParams(await body(req)));
  const reply = (error, note, extra) => send(res, 200, Object.assign({
    click_trans_id: p.click_trans_id, merchant_trans_id: p.merchant_trans_id, error, error_note: note }, extra || {}));
  const complete = String(p.action) === '1';
  const sign = md5([p.click_trans_id, p.service_id, E.CLICK_SECRET, p.merchant_trans_id,
    complete ? p.merchant_prepare_id : '', p.amount, p.action, p.sign_time].join(''));
  if (!E.CLICK_SECRET || sign !== p.sign_string) return reply(-1, 'SIGN CHECK FAILED!');
  if (String(p.service_id) !== String(E.CLICK_SERVICE_ID)) return reply(-1, 'SIGN CHECK FAILED!');
  const o = DB.orders[p.merchant_trans_id];
  if (!o || o.method !== 'click') return reply(-5, 'User does not exist');
  if (Math.abs(+p.amount - o.som) > 0.01) return reply(-2, 'Incorrect parameter amount');
  if (!complete) {
    if (o.state === 2) return reply(-4, 'Already paid');
    if (o.state === -1) return reply(-9, 'Transaction cancelled');
    o.state = 1; o.click_trans_id = p.click_trans_id; save();
    return reply(0, 'Success', { merchant_prepare_id: p.merchant_trans_id });
  }
  if (p.merchant_prepare_id !== p.merchant_trans_id || o.state === 0) return reply(-6, 'Transaction does not exist');
  if (o.state === 2) return reply(-4, 'Already paid');
  if (+p.error < 0) { o.state = -1; save(); return reply(-9, 'Transaction cancelled'); }
  o.state = 2; save(); grant(o.uid, o.plan, 'click');
  reply(0, 'Success', { merchant_confirm_id: p.merchant_trans_id });
}

/* ================= Payme (Merchant API, JSON-RPC) ================= */
const PE = (code, uz, data) => ({ code, message: { uz, ru: uz, en: uz }, data });
async function handlePayme(req, res) {
  let j; try { j = JSON.parse(await body(req)); } catch (e) { return send(res, 200, { error: PE(-32700, 'Parse error') }); }
  const out = r => send(res, 200, Object.assign({ jsonrpc: '2.0', id: j.id }, r));
  const auth = (req.headers.authorization || '').replace(/^Basic /, '');
  const want = Buffer.from('Paycom:' + (E.PAYME_KEY || '')).toString('base64');
  if (!E.PAYME_KEY || auth !== want) return out({ error: PE(-32504, 'Avtorizatsiya xato') });

  const P = j.params || {}, now = Date.now();
  const order = () => P.account && DB.orders[P.account.order_id];
  const checkOrder = () => {
    const o = order();
    if (!o || o.method !== 'payme') return PE(-31050, 'Buyurtma topilmadi', 'order_id');
    if (P.amount !== o.som * 100) return PE(-31001, "Summa noto'g'ri");
    if (o.state === 2) return PE(-31008, "Buyurtma to'langan");
    return null;
  };
  const view = t => ({ create_time: t.create_time, perform_time: t.perform_time, cancel_time: t.cancel_time,
    transaction: t.id, state: t.state, reason: t.reason });

  switch (j.method) {
    case 'CheckPerformTransaction': {
      const e = checkOrder(); return out(e ? { error: e } : { result: { allow: true } });
    }
    case 'CreateTransaction': {
      const ex = DB.payme[P.id];
      if (ex) return out(ex.state === 1 ? { result: { create_time: ex.create_time, transaction: ex.id, state: 1 } }
        : { error: PE(-31008, 'Tranzaksiya holati xato') });
      const e = checkOrder(); if (e) return out({ error: e });
      const o = order();
      if (o.payme_tx && DB.payme[o.payme_tx] && DB.payme[o.payme_tx].state === 1)
        return out({ error: PE(-31050, 'Buyurtma band', 'order_id') });
      DB.payme[P.id] = { id: P.id, order: P.account.order_id, time: P.time, create_time: now, perform_time: 0, cancel_time: 0, state: 1, reason: null, amount: P.amount };
      o.payme_tx = P.id; o.state = 1; save();
      return out({ result: { create_time: now, transaction: P.id, state: 1 } });
    }
    case 'PerformTransaction': {
      const t = DB.payme[P.id]; if (!t) return out({ error: PE(-31003, 'Tranzaksiya topilmadi') });
      if (t.state === 1) {
        t.state = 2; t.perform_time = now;
        const o = DB.orders[t.order]; o.state = 2; save(); grant(o.uid, o.plan, 'payme');
      }
      if (t.state !== 2) return out({ error: PE(-31008, 'Tranzaksiya holati xato') });
      return out({ result: { transaction: t.id, perform_time: t.perform_time, state: 2 } });
    }
    case 'CancelTransaction': {
      const t = DB.payme[P.id]; if (!t) return out({ error: PE(-31003, 'Tranzaksiya topilmadi') });
      if (t.state === 1) { t.state = -1; t.cancel_time = now; t.reason = P.reason; DB.orders[t.order].state = -1; }
      else if (t.state === 2) {
        t.state = -2; t.cancel_time = now; t.reason = P.reason;
        const o = DB.orders[t.order]; o.state = -1;
        const u = getUser(o.uid); u.until = (u.until || 0) - PLANS[o.plan].days * 864e5;      // Premiumni qaytarib olish
      }
      save();
      return out({ result: { transaction: t.id, cancel_time: t.cancel_time, state: t.state } });
    }
    case 'CheckTransaction': {
      const t = DB.payme[P.id]; if (!t) return out({ error: PE(-31003, 'Tranzaksiya topilmadi') });
      return out({ result: view(t) });
    }
    case 'GetStatement': {
      const list = Object.values(DB.payme).filter(t => t.time >= P.from && t.time <= P.to).map(t => Object.assign(view(t),
        { id: t.id, time: t.time, amount: t.amount, account: { order_id: t.order } }));
      return out({ result: { transactions: list } });
    }
    default: return out({ error: PE(-32601, 'Metod topilmadi') });
  }
}

/* ================= Telegram yangilanishlari (Stars to'lovi) ================= */
async function handleUpdate(u) {
  if (u.pre_checkout_query) {
    const q = u.pre_checkout_query, [uid, planId] = String(q.invoice_payload || '').split(':');
    const ok = q.currency === 'XTR' && PLANS[planId] && q.total_amount === PLANS[planId].stars && String(q.from.id) === uid;
    return tg('answerPreCheckoutQuery', { pre_checkout_query_id: q.id, ok: !!ok, error_message: ok ? undefined : "To'lovni tekshirib bo'lmadi" });
  }
  const sp = u.message && u.message.successful_payment;
  if (sp && sp.currency === 'XTR') {
    const [uid, planId, orderId] = String(sp.invoice_payload).split(':');
    const o = DB.orders[orderId];
    if (o && o.state === 2) return;                                   // ikki marta berilmasin
    if (o) { o.state = 2; o.charge = sp.telegram_payment_charge_id; save(); }
    grant(+uid, planId, 'stars ' + sp.telegram_payment_charge_id);
  }
}
let offset = 0;
async function poll() {                                               // BOT_POLLING=1 bo'lsagina ishlaydi
  for (;;) {
    const r = await tg('getUpdates', { offset, timeout: 30, allowed_updates: ['pre_checkout_query', 'message'] });
    if (!r.ok) { await new Promise(r => setTimeout(r, 3000)); continue; }
    for (const u of r.result) { offset = u.update_id + 1; try { await handleUpdate(u); } catch (e) { console.error(e); } }
  }
}

/* ================= /stream (Range qo'llab-quvvatlanadi) ================= */
async function handleStream(req, res, q) {
  const user = verifyInit(q.get('d'));
  if (!user) return send(res, 401, { error: 'auth' });
  const a = q.get('a') || '', e = q.get('e') || '', qual = q.get('q') || '';
  if (!/^\w+$/.test(a) || !/^\d+$/.test(e) || (qual && !/^\d+p$/.test(qual))) return send(res, 400, { error: 'params' });
  const prem = isPremium(getUser(user.id)), anime = findAnime(a);
  if (animePremium(anime) && !prem) return send(res, 403, { error: 'premium' });
  if (!prem && !(await isMember(user.id))) return send(res, 403, { error: 'subscribe' });
  let file = path.join(MEDIA_DIR, a, qual ? `${e}_${qual}.mp4` : `${e}.mp4`);
  if (!fs.existsSync(file)) file = path.join(MEDIA_DIR, a, `${e}.mp4`);
  if (!fs.existsSync(file)) return send(res, 404, { error: 'topilmadi' });
  const size = fs.statSync(file).size, m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  cors(res);
  if (m) {
    const s = m[1] ? +m[1] : 0, en = m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (s > en || s >= size) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${s}-${en}/${size}`, 'Content-Length': en - s + 1 });
    fs.createReadStream(file, { start: s, end: en }).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(file).pipe(res);
  }
}

/* ================= Router ================= */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'), q = url.searchParams, p = url.pathname;
    if (req.method === 'OPTIONS') { cors(res); res.writeHead(204); return res.end(); }
    if (p === '/') return send(res, 200, { ok: true, name: 'anidone' });
    if (p === '/check' && req.method === 'GET') return handleCheck(res, q);
    if (p === '/settings' && req.method === 'POST') return handleSettings(req, res);
    if (p === '/invoice' && req.method === 'GET') return handleInvoice(res, q);
    if (p === '/stream' && req.method === 'GET') return handleStream(req, res, q);
    if (p === '/pay/click' && req.method === 'POST') return handleClick(req, res);
    if (p === '/pay/payme' && req.method === 'POST') return handlePayme(req, res);
    if (p === '/tg-update' && req.method === 'POST') {                // botingiz yangilanishlarni shu yerga yo'naltirsa
      if (!E.UPDATE_SECRET || req.headers['x-secret'] !== E.UPDATE_SECRET) return send(res, 403, { error: 'secret' });
      try { await handleUpdate(JSON.parse(await body(req))); } catch (e) {}
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) { console.error(e); try { send(res, 500, { error: 'server' }); } catch (_) {} }
});
server.listen(PORT, () => {
  console.log(`Anidone server: http://localhost:${PORT}`);
  if (!BOT_TOKEN) console.warn('! BOT_TOKEN berilmagan — hamma so\'rov 401 qaytaradi');
  if (E.BOT_POLLING === '1') { tg('deleteWebhook', {}).then(poll); console.log('Bot polling yoqilgan'); }
});
module.exports = { handleUpdate, grant, verifyInit };
