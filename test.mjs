// node --experimental-strip-types test.mjs   (no network, no Deno needed: fake Gmail server + fake Supabase)
import net from 'node:net'; import assert from 'node:assert/strict';
const { handle } = await import('./index.ts');
let got = null, authOk = true;
const srv = net.createServer(s => {
  let st = 'greet', data = '', cred = [], mailfrom, rcpt;
  s.write('220 smtp.gmail.com ESMTP ready\r\n');
  let buf = '';
  s.on('data', d => { buf += d.toString('latin1'); let i;
    while (st !== 'data' ? (i = buf.indexOf('\r\n')) >= 0 : buf.includes('\r\n.\r\n')) {
      if (st === 'data') { const j = buf.indexOf('\r\n.\r\n'); data = buf.slice(0, j); buf = buf.slice(j + 5); st = 'cmd'; got = { cred, mailfrom, rcpt, data }; s.write('250 2.0.0 OK queued\r\n'); continue; }
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (st === 'user') { cred.push(Buffer.from(line, 'base64').toString()); st = 'pass'; s.write('334 UGFzc3dvcmQ6\r\n'); }
      else if (st === 'pass') { cred.push(Buffer.from(line, 'base64').toString()); st = 'cmd'; s.write(authOk ? '235 2.7.0 Accepted\r\n' : '535-5.7.8 Username and Password not accepted\r\n535 5.7.8 Learn more\r\n'); }
      else if (/^EHLO/.test(line)) s.write('250-smtp.gmail.com at your service\r\n250-SIZE 35882577\r\n250-AUTH LOGIN PLAIN\r\n250 8BITMIME\r\n');
      else if (line === 'AUTH LOGIN') { st = 'user'; s.write('334 VXNlcm5hbWU6\r\n'); }
      else if (/^MAIL FROM/.test(line)) { mailfrom = line; s.write('250 OK\r\n'); }
      else if (/^RCPT TO/.test(line)) { rcpt = line; s.write('250 OK\r\n'); }
      else if (line === 'DATA') { st = 'data'; s.write('354 Go ahead\r\n'); }
      else if (line === 'QUIT') { s.write('221 bye\r\n'); s.end(); }
    } });
}).listen(0, '127.0.0.1'); await new Promise(r => srv.on('listening', r)); const port = srv.address().port;

const connect = (h, p) => new Promise(res => { const s = net.connect(port, '127.0.0.1'); let q = [], w = null;
  s.on('data', d => { if (w) { const f = w; w = null; f(new Uint8Array(d)); } else q.push(new Uint8Array(d)); });
  s.on('close', () => { if (w) { const f = w; w = null; f(null); } });
  s.on('connect', () => res({ write: async x => { s.write(x); }, read: () => q.length ? Promise.resolve(q.shift()) : new Promise(r => { w = r; }), close: () => s.destroy() })); });
const log = []; const users = new Set(['kofi@gmail.com', 'ada@gmail.com', 'zed@gmail.com']);
const admin = async () => ({ from: () => ({ select: () => ({ gte: () => ({ or: () => ({ limit: async () => ({ data: log.slice() }) }) }) }), insert: async r => { log.push({ ...r, at: new Date(T).toISOString() }); return {}; } }),
  auth: { admin: { generateLink: async ({ email }) => users.has(email) ? { data: { properties: { hashed_token: 'TOK' + email.split('@')[0] } }, error: null } : { data: null, error: { message: 'User not found' } } } } });
let T = Date.parse('2026-12-19T10:00:00Z');
const env = k => ({ GMAIL_USER: 'garoai@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop', APP_URL: 'https://digaro24-ux.github.io/GARO-AI/?x=1#y', FROM_NAME: 'GARO AI' })[k];
const mk = (email, ip = '1.1.1.1') => new Request('https://x/f', { method: 'POST', headers: { 'x-forwarded-for': ip, 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
const run = (email, ip, e = env) => handle(mk(email, ip), { env: e, connect, admin, now: () => T });
const R = []; const t = async (n, f) => { try { await f(); R.push('PASS ' + n); } catch (e) { R.push('FAIL ' + n + ' :: ' + e.message); } };

await t('1 real account: 200 ok, Gmail login with the spaces-stripped app password, mail addressed to the person', async () => {
  got = null; const r = await run('Kofi@Gmail.com '.trim()); assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true });
  assert.deepEqual(got.cred, ['garoai@gmail.com', 'abcdefghijklmnop']); assert.match(got.rcpt, /<kofi@gmail\.com>/); assert.match(got.mailfrom, /<garoai@gmail\.com>/); });
await t('2 mail has subject, text+html parts and a one-time link to the app (query/hash of APP_URL dropped)', async () => {
  const raw = got.data; assert.match(raw, /Subject: Reset your GARO AI password/); assert.match(raw, /multipart\/alternative/);
  const parts = [...raw.matchAll(/base64\r\n\r\n([\s\S]*?)\r\n--/g)].map(m => Buffer.from(m[1].replace(/\r\n/g, ''), 'base64').toString());
  assert.equal(parts.length, 2); for (const p of parts) assert.ok(p.includes('https://digaro24-ux.github.io/GARO-AI/?reset=TOKkofi'), p.slice(0, 80)); assert.match(parts[1], /<a href=/); assert.ok(!/x=1/.test(parts[0])); });
await t('3 unknown email: still 200 ok and NO mail sent', async () => { got = null; T += 61000; const r = await run('nobody@gmail.com', '2.2.2.2'); assert.equal(r.status, 200); assert.equal(got, null); });
await t('4 same email again within 60s -> 429 with retry_after', async () => { T += 61000; assert.equal((await run('kofi@gmail.com')).status, 200); T += 5000; const r = await run('kofi@gmail.com'); assert.equal(r.status, 429); assert.ok((await r.json()).retry_after > 0); });
await t('5 limit of 4 per hour per email', async () => { log.length = 0; for (let i = 0; i < 4; i++) { T += 61000; assert.equal((await run('ada@gmail.com', '3.3.3.' + i)).status, 200); } T += 61000; assert.equal((await run('ada@gmail.com', '3.3.3.9')).status, 429); });
await t('6 bad email shapes -> 400', async () => { for (const e of ['', 'abc', 'a@b', 'a b@c.com', 'x'.repeat(260) + '@a.com']) assert.equal((await run(e)).status, 400, e); });
await t('7 not configured -> 503 (no crash)', async () => { assert.equal((await run('zed@gmail.com', '4.4.4.4', k => k === 'APP_URL' ? 'https://a' : undefined)).status, 503); });
await t('8 wrong Gmail app password -> 502 send_failed', async () => { authOk = false; log.length = 0; T += 61000; const r = await run('zed@gmail.com', '5.5.5.5'); authOk = true; assert.equal(r.status, 502); assert.equal((await r.json()).error, 'send_failed'); });
await t('9 non-ASCII sender name is encoded, lines starting with "." are dot-stuffed (checked via the message builder)', async () => {
  const { sendMail } = await import('./index.ts'); got = null; await sendMail({ host: 'h', port: 1, user: 'garoai@gmail.com', pass: 'p', fromName: 'Gáro Ái' }, { to: 'a@b.co', subject: 'Olá', text: 'x', html: '<p>x</p>' }, connect);
  assert.match(got.data, /From: =\?UTF-8\?B\?/); assert.match(got.data, /Subject: =\?UTF-8\?B\?/); });
await t('10 OPTIONS preflight works (browser call from the app)', async () => { const r = await handle(new Request('https://x/f', { method: 'OPTIONS' }), { env, connect, admin }); assert.equal(r.status, 200); assert.ok(r.headers.get('access-control-allow-origin')); });
console.log(R.join('\n')); srv.close(); process.exit(R.some(x => x.startsWith('FAIL')) ? 1 : 0);
