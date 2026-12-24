// 不需要網路的驗證腳本：node scripts/verify-api.mjs（或 npm test）
import assert from 'node:assert/strict';
import { generateKeyPairSync, createSign } from 'node:crypto';
import {
  validateDonation, validateSponsor, validateContact, isHoneypot, csvCell, toCsv, rateLimit,
  todayTW, isRealDate, parseEmailList, likeEscape,
} from '../src/validate.js';
import { verifyAccessJwt, roleFor, getAdmin, _resetJwksCache } from '../src/access.js';

let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log('  ✓', name); };
const NOW = new Date('2026-12-21T04:00:00Z'); // 台灣 12:00

const goodDon = { name: ' 王小明 ', anonymous: false, amount: 1000, transferDate: '2026-12-20', last5: '12345',
  email: 'A@B.com', needReceipt: false, publicThanks: true, consent: true, website: '' };

await t('捐款：正常資料、trim、email 轉小寫', () => {
  const r = validateDonation(goodDon, NOW);
  assert.ok(r.ok); assert.equal(r.value.name, '王小明'); assert.equal(r.value.email, 'a@b.com');
});
await t('捐款：金額邊界與型別', () => {
  for (const a of [0, -1, 1000001, 1.5, 'abc', null, NaN]) assert.ok(validateDonation({ ...goodDon, amount: a }, NOW).fields.amount, String(a));
  assert.ok(validateDonation({ ...goodDon, amount: 1 }, NOW).ok);
  assert.ok(validateDonation({ ...goodDon, amount: 1000000 }, NOW).ok);
});
await t('捐款：日期不可未來／不存在', () => {
  assert.ok(validateDonation({ ...goodDon, transferDate: '2026-12-22' }, NOW).fields.transferDate);
  assert.ok(validateDonation({ ...goodDon, transferDate: '2026-12-21' }, NOW).ok);
  assert.ok(validateDonation({ ...goodDon, transferDate: '2026-02-30' }, NOW).fields.transferDate);
  assert.ok(!isRealDate('2026/12/01'));
});
await t('捐款：後五碼、收據抬頭、同意', () => {
  for (const l of ['1234', '123456', 'abcde', '12 45']) assert.ok(validateDonation({ ...goodDon, last5: l }, NOW).fields.last5);
  assert.ok(validateDonation({ ...goodDon, needReceipt: true }, NOW).fields.receiptTitle);
  assert.ok(validateDonation({ ...goodDon, needReceipt: true, receiptTitle: '某公司' }, NOW).ok);
  assert.ok(validateDonation({ ...goodDon, consent: 'true' }, NOW).fields.consent);
  assert.ok(validateDonation({ ...goodDon, anonymous: 'yes' }, NOW).fields.anonymous);
});
await t('捐款：欄位長度與 email 格式', () => {
  assert.ok(validateDonation({ ...goodDon, name: 'a'.repeat(51) }, NOW).fields.name);
  assert.ok(validateDonation({ ...goodDon, email: 'not-an-email' }, NOW).fields.email);
  assert.ok(validateDonation({ ...goodDon, name: 123 }, NOW).fields.name);
  assert.ok(validateDonation({}, NOW).fields.consent);
});
await t('贊助：統編、方案、電話', () => {
  const g = { company: 'ACME', taxId: '12345678', contactName: '陳', email: 'x@y.tw', phone: '0912-345-678', tier: 'polar', message: '你好', consent: true };
  assert.ok(validateSponsor(g).ok);
  assert.ok(validateSponsor({ ...g, taxId: '' }).ok);
  assert.ok(validateSponsor({ ...g, taxId: '1234567' }).fields.taxId);
  assert.ok(validateSponsor({ ...g, tier: 'gold' }).fields.tier);
  assert.ok(validateSponsor({ ...g, phone: 'abc' }).fields.phone);
  assert.ok(validateSponsor({ ...g, message: 'a'.repeat(2001) }).fields.message);
});
await t('聯絡：類別與必填', () => {
  const g = { name: 'A', email: 'a@b.co', category: 'media', message: 'hi', consent: true };
  assert.ok(validateContact(g).ok);
  assert.ok(validateContact({ ...g, category: 'x' }).fields.category);
  assert.ok(validateContact({ ...g, message: '   ' }).fields.message);
});
await t('控制字元被移除、換行保留（多行欄位）', () => {
  const r = validateContact({ name: 'A\u0000B', email: 'a@b.co', category: 'other', message: 'l1\nl2\u0007', consent: true });
  assert.equal(r.value.name, 'AB'); assert.equal(r.value.message, 'l1\nl2');
});
await t('蜜罐', () => { assert.ok(isHoneypot({ website: 'http://spam' })); assert.ok(!isHoneypot({ website: '  ' })); assert.ok(!isHoneypot({})); });
await t('CSV：防公式注入、跳脫、BOM', () => {
  assert.equal(csvCell('=1+1'), '"\'=1+1"');
  for (const c of ['+1', '-1', '@x', '\tx']) assert.ok(csvCell(c).startsWith('"\''), c);
  assert.equal(csvCell('a"b,c'), '"a""b,c"');
  assert.equal(csvCell(null), '""'); assert.equal(csvCell(5), '"5"');
  const csv = toCsv([{ key: 'n', label: '姓名' }], [{ n: '=cmd' }]);
  assert.ok(csv.startsWith('\uFEFF')); assert.ok(csv.includes('"\'=cmd"'));
});
await t('限流：第 6 次被擋、視窗過後恢復、不同 key 獨立', () => {
  const s = new Map(); const o = { limit: 5, windowMs: 60000 };
  for (let i = 0; i < 5; i++) assert.ok(rateLimit(s, 'a', { ...o, now: 1000 + i }));
  assert.ok(!rateLimit(s, 'a', { ...o, now: 2000 }));
  assert.ok(rateLimit(s, 'b', { ...o, now: 2000 }));
  assert.ok(rateLimit(s, 'a', { ...o, now: 62000 }));
});
await t('雜項：todayTW、email 清單、LIKE 跳脫', () => {
  assert.equal(todayTW(new Date('2026-12-21T17:00:00Z')), '2026-12-22');
  assert.deepEqual(parseEmailList(' A@x.com, b@y.com ,,'), ['a@x.com', 'b@y.com']);
  assert.equal(likeEscape('50%_\\'), '50\\%\\_\\\\');
});

// ---- Access JWT（用本機產生的金鑰模擬，不連網）----
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64u = (b) => Buffer.from(b).toString('base64url');
function mkJwt(over = {}, { kid = 'k1', key = privateKey } = {}) {
  const h = b64u(JSON.stringify({ alg: 'RS256', kid }));
  const p = b64u(JSON.stringify({ iss: 'https://team.cloudflareaccess.com', aud: ['AUD1'], email: 'Me@Ex.com',
    exp: Math.floor(NOW / 1000) + 600, ...over }));
  const sig = createSign('RSA-SHA256').update(h + '.' + p).sign(key).toString('base64url');
  return `${h}.${p}.${sig}`;
}
const env = { CF_ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com', CF_ACCESS_AUD: 'AUD1',
  ADMIN_EMAILS: 'me@ex.com', VIEWER_EMAILS: 'v@ex.com', ENVIRONMENT: 'production' };
let fetches = 0;
const fetchFn = async () => { fetches++; return { ok: true, json: async () => ({ keys: [jwk] }) }; };
const opt = { fetchFn, now: +NOW };

await t('Access：正確 JWT 通過，公鑰有快取', async () => {
  _resetJwksCache(); fetches = 0;
  assert.equal((await verifyAccessJwt(mkJwt(), env, opt)).email, 'Me@Ex.com');
  await verifyAccessJwt(mkJwt(), env, opt);
  assert.equal(fetches, 1);
});
await t('Access：過期、aud 錯、iss 錯、簽章錯、alg none 都拒絕', async () => {
  const bad = [mkJwt({ exp: Math.floor(NOW / 1000) - 3600 }), mkJwt({ aud: ['OTHER'] }), mkJwt({ iss: 'https://evil.com' }),
    mkJwt({}, { key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey }), mkJwt({}, { kid: 'nope' }),
    b64u('{"alg":"none","kid":"k1"}') + '.' + b64u('{"aud":["AUD1"],"email":"me@ex.com"}') + '.', 'abc', ''];
  for (const tk of bad) await assert.rejects(verifyAccessJwt(tk, env, opt));
  await assert.rejects(verifyAccessJwt(mkJwt(), { ...env, CF_ACCESS_AUD: '' }, opt));
});
await t('角色：admin／viewer／其他', () => {
  assert.equal(roleFor('ME@ex.com', env), 'admin'); assert.equal(roleFor('v@ex.com', env), 'viewer');
  assert.equal(roleFor('x@ex.com', env), null); assert.equal(roleFor('', env), null);
});
await t('getAdmin：無標頭 401、不在名單 403、DEV 捷徑只在 dev 生效', async () => {
  const req = (h = {}) => new Request('https://x/api/admin/me', { headers: h });
  await assert.rejects(getAdmin(req(), env, opt), (e) => e.status === 401);
  await assert.rejects(getAdmin(req({ 'Cf-Access-Jwt-Assertion': mkJwt({ email: 'x@ex.com' }) }), env, opt), (e) => e.status === 403);
  assert.equal((await getAdmin(req({ 'Cf-Access-Jwt-Assertion': mkJwt() }), env, opt)).role, 'admin');
  await assert.rejects(getAdmin(req(), { ...env, DEV_ADMIN_EMAIL: 'me@ex.com' }, opt), (e) => e.status === 401); // 正式環境忽略
  assert.equal((await getAdmin(req(), { ...env, ENVIRONMENT: 'dev', DEV_ADMIN_EMAIL: 'me@ex.com' }, opt)).role, 'admin');
});

// ======================================================================
// 內容管理（公告／贊助商／照片／設定／上傳）
// 前半：純函式驗證（離線）。後半：用 wrangler 的 unstable_dev 啟動「真的」本機 Worker
//（workerd + 本機 D1 + 本機 R2 模擬，不連網、不碰線上資料；R2 本機模擬不需要額外旗標），
// 再用 fetch 打 API。每個實例用暫存資料夾存資料，測完自動刪除。
// ======================================================================
import { sniffImage, validateSettings, validateContent } from '../src/content-validate.js';
import { unstable_dev } from 'wrangler';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, cpSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

await t('內容驗證：圖片位元組判斷（png/jpeg/gif/webp 通過，svg／文字／空檔拒絕）', () => {
  assert.equal(sniffImage(PNG).ext, 'png');
  assert.equal(sniffImage(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0)).type, 'image/jpeg');
  assert.equal(sniffImage(Buffer.from('GIF89a....')).ext, 'gif');
  assert.equal(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')).ext, 'webp');
  assert.equal(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  assert.equal(sniffImage(Buffer.from('hello world, not an image')), null);
  assert.equal(sniffImage(new Uint8Array(0)), null);
});
await t('內容驗證：設定白名單、網址、長度、控制字元', () => {
  assert.ok(validateSettings({ contact_email: 'a@b.tw', social_github: 'https://github.com/x', stat_hours: '300+' }).ok);
  assert.ok(validateSettings({ evil: 'x' }).fields.evil);
  assert.ok(validateSettings({ __proto__x: 'x' }).fields.__proto__x);
  assert.ok(validateSettings({ social_github: 'javascript:alert(1)' }).fields.social_github);
  assert.ok(validateSettings({ social_github: '' }).ok);
  assert.ok(validateSettings({ contact_email: 'a'.repeat(201) }).fields.contact_email);
  assert.ok(validateSettings({ contact_email: 'a\u0000b' }).fields.contact_email);
  assert.ok(validateSettings({}).fields.settings);
});
await t('內容驗證：公告／贊助商／照片欄位', () => {
  const okNews = { title: '標題', date: '2026-12-01', summary: '摘要' };
  const r = validateContent('news', okNews);
  assert.ok(r.ok); assert.equal(r.value.pinned, 0); assert.equal(r.value.published, 1); assert.equal(r.value.content, '');
  assert.ok(validateContent('news', { ...okNews, date: '2026-02-30' }).fields.date);
  assert.ok(validateContent('news', { ...okNews, summary: 'a'.repeat(301) }).fields.summary);
  assert.ok(validateContent('news', { ...okNews, content: 'a'.repeat(5001) }).fields.content);
  assert.ok(validateContent('news', { ...okNews, role: 'x' }).fields.role);
  assert.ok(validateContent('news', { ...okNews, pinned: 'yes' }).fields.pinned);
  assert.ok(validateContent('sponsors', { name: 'A', amount: -1 }).fields.amount);
  assert.ok(validateContent('sponsors', { name: 'A', amount: 1.5 }).fields.amount);
  assert.ok(validateContent('sponsors', { name: 'A', url: 'ftp://x' }).fields.url);
  assert.ok(validateContent('sponsors', { name: 'A', tier: 'gold' }).fields.tier);
  assert.ok(validateContent('sponsors', { name: 'A', amount: null, url: '' }).ok);
  assert.ok(validateContent('photos', { title: 'T', category: 'build' }).fields.image_key);
  assert.ok(validateContent('photos', { title: 'T', category: 'x', image_key: 'u/../../x.png' }).fields.image_key);
  assert.ok(validateContent('news', {}, { partial: true }).fields._);
});

// ---- 啟動本機 Worker ----
const tmp = mkdtempSync(join(tmpdir(), 'gammaland-test-'));
const workers = [];
const dirAdmin = join(tmp, 'admin'), dirViewer = join(tmp, 'viewer'), dirEmpty = join(tmp, 'empty');
mkdirSync(dirAdmin); mkdirSync(dirEmpty);
const cleanEnv = { ...process.env };
for (const k of ['HTTPS_PROXY', 'HTTP_PROXY', 'https_proxy', 'http_proxy']) delete cleanEnv[k];
execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dirAdmin],
  { cwd: ROOT, stdio: 'pipe', env: cleanEnv });
cpSync(dirAdmin, dirViewer, { recursive: true });

async function start(persistTo, vars) {
  const w = await unstable_dev(join(ROOT, 'src/worker.js'), {
    config: join(ROOT, 'wrangler.jsonc'), local: true, persist: true, persistTo, vars, logLevel: 'error',
    experimental: { disableExperimentalWarning: true, disableDevRegistry: true, testMode: true },
  });
  workers.push(w);
  return w;
}
const base = { ENVIRONMENT: 'dev', ADMIN_EMAILS: 'boss@test.tw', VIEWER_EMAILS: 'look@test.tw' };
let A, V, N; // A=管理員、V=唯讀、N=未登入（正式環境設定、沒有資料表）
try {
  [A, V, N] = await Promise.all([
    start(dirAdmin, { ...base, DEV_ADMIN_EMAIL: 'boss@test.tw' }),
    start(dirViewer, { ...base, DEV_ADMIN_EMAIL: 'look@test.tw' }),
    start(dirEmpty, { ...base, ENVIRONMENT: 'production', DEV_ADMIN_EMAIL: '' }),
  ]);

  const call = async (w, method, path, { body, headers = {}, form } = {}) => {
    const init = { method, headers: { ...headers } };
    if (form) init.body = form;
    else if (body !== undefined && method !== 'GET' && method !== 'HEAD') { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
    const res = await fetch(`http://${w.address}:${w.port}${path}`, init); // 用 Node 內建 fetch（multipart 才正確）
    const buf = Buffer.from(await res.arrayBuffer());
    let data = null;
    if ((res.headers.get('content-type') || '').includes('json')) data = JSON.parse(buf.toString('utf8'));
    return { status: res.status, headers: res.headers, data, buf };
  };
  const png = (name = 'a.png', bytes = PNG) => { const f = new FormData(); f.append('file', new Blob([bytes], { type: 'image/png' }), name); return f; };
  const ids = async (w, path, field = 'id') => (await call(w, 'GET', path)).data[path.includes('admin') ? 'items' : path.split('/').pop()].map((x) => x[field]);

  await t('API：資料表不存在時 /api/content 回 200＋空陣列＋settings:{}', async () => {
    const r = await call(N, 'GET', '/api/content');
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, { ok: true, news: [], sponsors: [], photos: [], settings: {} });
  });
  await t('API：公開 /api/content 空資料格式與快取標頭；只能 GET', async () => {
    const r = await call(A, 'GET', '/api/content');
    assert.equal(r.status, 200);
    assert.deepEqual(r.data, { ok: true, news: [], sponsors: [], photos: [], settings: {} });
    assert.equal(r.headers.get('cache-control'), 'public, max-age=60, stale-while-revalidate=300');
    assert.equal((await call(A, 'POST', '/api/content', { body: {} })).status, 405);
  });
  await t('API：原有表單路由行為不變（GET 仍 405＋Allow: POST）', async () => {
    const r = await call(A, 'GET', '/api/contact');
    assert.equal(r.status, 405); assert.equal(r.headers.get('allow'), 'POST');
  });
  await t('未登入：後台內容 API 全部 401，公開 API 不受影響', async () => {
    for (const [m, p] of [['GET', '/api/admin/content/news'], ['POST', '/api/admin/content/sponsors'], ['GET', '/api/admin/settings'],
      ['PUT', '/api/admin/settings'], ['POST', '/api/admin/upload'], ['DELETE', '/api/admin/content/photos/1']]) {
      assert.equal((await call(N, m, p, { body: {} })).status, 401, m + ' ' + p);
    }
  });
  await t('viewer：可讀（GET 200）、所有寫入 403', async () => {
    assert.equal((await call(V, 'GET', '/api/admin/content/news')).status, 200);
    assert.equal((await call(V, 'GET', '/api/admin/settings')).status, 200);
    const n = { title: 'x', date: '2026-12-01', summary: 'y' };
    assert.equal((await call(V, 'POST', '/api/admin/content/news', { body: n })).status, 403);
    assert.equal((await call(V, 'PATCH', '/api/admin/content/news/1', { body: n })).status, 403);
    assert.equal((await call(V, 'DELETE', '/api/admin/content/news/1')).status, 403);
    assert.equal((await call(V, 'POST', '/api/admin/content/sponsors/reorder', { body: { ids: [1] } })).status, 403);
    assert.equal((await call(V, 'PUT', '/api/admin/settings', { body: { settings: { stat_hours: '1' } } })).status, 403);
    assert.equal((await call(V, 'POST', '/api/admin/upload', { form: png() })).status, 403);
  });
  await t('跨站 Origin：所有寫入 403（GET 不受影響）', async () => {
    const h = { Origin: 'https://evil.example' };
    const n = { title: 'x', date: '2026-12-01', summary: 'y' };
    assert.equal((await call(A, 'POST', '/api/admin/content/news', { body: n, headers: h })).status, 403);
    assert.equal((await call(A, 'PATCH', '/api/admin/content/news/1', { body: n, headers: h })).status, 403);
    assert.equal((await call(A, 'DELETE', '/api/admin/content/news/1', { headers: h })).status, 403);
    assert.equal((await call(A, 'PUT', '/api/admin/settings', { body: { settings: { stat_hours: '1' } }, headers: h })).status, 403);
    assert.equal((await call(A, 'POST', '/api/admin/upload', { form: png(), headers: h })).status, 403);
    assert.equal((await call(A, 'GET', '/api/admin/content/news', { headers: h })).status, 200);
    assert.equal((await call(A, 'GET', '/api/admin/content/news')).data.items.length, 0); // 上面都沒寫進去
  });

  await t('公告：建立、列出、修改、刪除；pinned 先、再 date 新到舊；未發佈只在後台', async () => {
    const mk = (o) => call(A, 'POST', '/api/admin/content/news', { body: { summary: 's', ...o } });
    const a = (await mk({ title: 'N1', date: '2026-12-01' })).data;
    const b = (await mk({ title: 'N2', date: '2026-12-10' })).data;
    const c = (await mk({ title: 'N3 置頂', date: '2025-01-01', pinned: true, content: '內文\n第二行' })).data;
    const d = (await mk({ title: 'N4 草稿', date: '2026-12-20', published: false })).data;
    assert.ok(a.ok && a.id > 0);
    const pub = (await call(A, 'GET', '/api/content')).data.news;
    assert.deepEqual(pub.map((x) => x.title), ['N3 置頂', 'N2', 'N1']);
    assert.equal(pub[0].pinned, true); assert.equal(pub[1].pinned, false); assert.equal(pub[0].content, '內文\n第二行');
    assert.deepEqual(Object.keys(pub[0]).sort(), ['content', 'date', 'id', 'pinned', 'summary', 'title']);
    const adm = (await call(A, 'GET', '/api/admin/content/news')).data.items;
    assert.deepEqual(adm.map((x) => x.title), ['N3 置頂', 'N4 草稿', 'N2', 'N1']);
    assert.equal(adm[1].published, 0); assert.ok(adm[0].created_at && adm[0].updated_at);
    // 修改（部分更新）
    assert.equal((await call(A, 'PATCH', `/api/admin/content/news/${d.id}`, { body: { published: true } })).data.ok, true);
    assert.equal((await call(A, 'GET', '/api/content')).data.news[1].title, 'N4 草稿');
    assert.equal((await call(A, 'PATCH', `/api/admin/content/news/${a.id}`, { body: { title: '  改過  ', pinned: true } })).status, 200);
    assert.equal((await call(A, 'GET', '/api/content')).data.news.find((x) => x.id === a.id).title, '改過');
    assert.equal((await call(A, 'PATCH', '/api/admin/content/news/99999', { body: { title: 'x' } })).status, 404);
    assert.equal((await call(A, 'PATCH', `/api/admin/content/news/${a.id}`, { body: {} })).status, 400);
    // 刪除
    assert.equal((await call(A, 'DELETE', `/api/admin/content/news/${b.id}`)).data.ok, true);
    assert.equal((await call(A, 'DELETE', `/api/admin/content/news/${b.id}`)).status, 404);
    assert.ok(!(await call(A, 'GET', '/api/content')).data.news.some((x) => x.id === b.id));
  });
  await t('公告：驗證錯誤 400 並回 fields；SQL 字元只當純文字存', async () => {
    const bad = async (o, field) => {
      const r = await call(A, 'POST', '/api/admin/content/news', { body: { title: 't', date: '2026-12-01', summary: 's', ...o } });
      assert.equal(r.status, 400, JSON.stringify(o)); assert.ok(r.data.fields[field], field);
    };
    await bad({ title: 'a'.repeat(121) }, 'title');
    await bad({ title: '   ' }, 'title');
    await bad({ date: '2026-02-30' }, 'date');
    await bad({ summary: 'a'.repeat(301) }, 'summary');
    await bad({ content: 'a'.repeat(5001) }, 'content');
    await bad({ pinned: 'maybe' }, 'pinned');
    await bad({ id: 1, hacker: 1 }, 'hacker');
    const r = await call(A, 'POST', '/api/admin/content/news', { headers: { 'Content-Type': 'text/plain' }, form: 'x' });
    assert.equal(r.status, 415);
    const evil = "'); DROP TABLE news;--";
    const ok = await call(A, 'POST', '/api/admin/content/news', { body: { title: evil, date: '2026-11-01', summary: '<b>x</b>' } });
    assert.equal(ok.status, 200);
    const item = (await call(A, 'GET', '/api/admin/content/news')).data.items.find((x) => x.id === ok.data.id);
    assert.equal(item.title, evil); assert.equal(item.summary, '<b>x</b>');
    await call(A, 'DELETE', `/api/admin/content/news/${ok.data.id}`);
  });

  await t('贊助商：建立／列出／修改／刪除；amount 大到小（NULL 當 0）→ sort_order → id；隱藏者不公開', async () => {
    const mk = (o) => call(A, 'POST', '/api/admin/content/sponsors', { body: o });
    const s1 = (await mk({ name: 'S 小額', tier: 'cub', amount: 1000, url: 'https://a.example' })).data.id;
    const s2 = (await mk({ name: 'S 大額', tier: 'polar', amount: 100000 })).data.id;
    const s3 = (await mk({ name: 'S 無金額甲' })).data.id;
    const s4 = (await mk({ name: 'S 無金額乙', sort_order: 0 })).data.id;
    const s5 = (await mk({ name: 'S 隱藏', amount: 999999, visible: false })).data.id;
    assert.ok([s1, s2, s3, s4, s5].every((x) => x > 0));
    const pub = (await call(A, 'GET', '/api/content')).data.sponsors;
    assert.deepEqual(pub.map((x) => x.name), ['S 大額', 'S 小額', 'S 無金額甲', 'S 無金額乙']);
    assert.deepEqual(pub[0], { id: s2, name: 'S 大額', logo: null, url: null, tier: 'polar', amount: 100000 });
    assert.equal(pub[1].url, 'https://a.example'); assert.equal(pub[2].amount, null); assert.equal(pub[2].tier, 'undecided');
    assert.equal((await call(A, 'GET', '/api/admin/content/sponsors')).data.items.length, 5);
    // sort_order：數字小的在前
    await call(A, 'PATCH', `/api/admin/content/sponsors/${s4}`, { body: { sort_order: 0 } });
    await call(A, 'PATCH', `/api/admin/content/sponsors/${s3}`, { body: { sort_order: 5 } });
    assert.deepEqual((await call(A, 'GET', '/api/content')).data.sponsors.map((x) => x.id).slice(2), [s4, s3]);
    // 修改與驗證
    assert.equal((await call(A, 'PATCH', `/api/admin/content/sponsors/${s1}`, { body: { amount: 200000, tier: 'crystal', url: '' } })).status, 200);
    const top = (await call(A, 'GET', '/api/content')).data.sponsors[0];
    assert.equal(top.id, s1); assert.equal(top.amount, 200000); assert.equal(top.url, null);
    for (const o of [{ amount: -1 }, { amount: 1.5 }, { amount: 100000001 }, { tier: 'gold' }, { url: 'javascript:alert(1)' },
      { url: 'ftp://x.y' }, { logo_key: '../../etc/passwd' }, { name: '' }]) {
      assert.equal((await call(A, 'PATCH', `/api/admin/content/sponsors/${s1}`, { body: o })).status, 400, JSON.stringify(o));
    }
    assert.equal((await call(A, 'DELETE', `/api/admin/content/sponsors/${s5}`)).data.ok, true);
    for (const id of [s1, s2, s3, s4]) await call(A, 'DELETE', `/api/admin/content/sponsors/${id}`);
    assert.equal((await call(A, 'GET', '/api/admin/content/sponsors')).data.items.length, 0);
  });

  await t('排序：sponsors／photos reorder 依序寫入 sort_order；壞參數 400；news 無 reorder', async () => {
    const sp = [];
    for (const n of ['甲', '乙', '丙']) sp.push((await call(A, 'POST', '/api/admin/content/sponsors', { body: { name: n } })).data.id);
    const r = await call(A, 'POST', '/api/admin/content/sponsors/reorder', { body: { ids: [sp[2], sp[0], sp[1]] } });
    assert.equal(r.data.ok, true);
    assert.deepEqual((await call(A, 'GET', '/api/content')).data.sponsors.map((x) => x.name), ['丙', '甲', '乙']);
    const adm = (await call(A, 'GET', '/api/admin/content/sponsors')).data.items;
    assert.deepEqual(adm.map((x) => x.sort_order), [0, 1, 2]);
    for (const ids of [undefined, [], [1, 1], ['a'], [0], [1.5]]) {
      assert.equal((await call(A, 'POST', '/api/admin/content/sponsors/reorder', { body: { ids } })).status, 400, JSON.stringify(ids));
    }
    assert.equal((await call(A, 'POST', '/api/admin/content/news/reorder', { body: { ids: [1] } })).status, 404);
    for (const id of sp) await call(A, 'DELETE', `/api/admin/content/sponsors/${id}`);
  });

  let key1, key2;
  await t('上傳：合法 PNG 通過；回傳 key 格式；/media/<key> 取回內容與 Content-Type', async () => {
    const r = await call(A, 'POST', '/api/admin/upload', { form: png('whatever.txt') }); // 不信任副檔名
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.match(r.data.key, /^u\/\d{4}\/\d{2}\/[a-f0-9]{24}\.png$/);
    assert.equal(r.data.url, '/media/' + r.data.key);
    key1 = r.data.key;
    const m = await call(A, 'GET', r.data.url);
    assert.equal(m.status, 200);
    assert.equal(m.headers.get('content-type'), 'image/png');
    assert.equal(m.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.equal(m.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(m.buf.equals(PNG));
    // /media 是公開路由（不經 getAdmin）：未登入的實例對不存在的 key 回 404 而不是 401
    assert.equal((await call(N, 'GET', r.data.url)).status, 404);
    const r2 = await call(A, 'POST', '/api/admin/upload', { form: png() });
    key2 = r2.data.key; assert.notEqual(key1, key2); // key 隨機
  });
  await t('上傳：偽裝成 png 的文字檔、SVG、空檔、缺欄位被拒；jpeg/gif/webp 通過', async () => {
    const f = (bytes, name, type) => { const x = new FormData(); x.append('file', new Blob([bytes], { type }), name); return x; };
    for (const [bytes, name, type] of [
      [Buffer.from('this is plain text, not a png'), 'fake.png', 'image/png'],
      [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'x.svg', 'image/svg+xml'],
      [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'fake.png', 'image/png'],
      [Buffer.from('<?xml version="1.0"?><svg/>'), 'x.png', 'image/png'],
      [Buffer.alloc(0), 'empty.png', 'image/png'],
    ]) {
      const r = await call(A, 'POST', '/api/admin/upload', { form: f(bytes, name, type) });
      assert.equal(r.status, 400, name + ' ' + bytes.length);
    }
    const noFile = new FormData(); noFile.append('other', 'x');
    assert.equal((await call(A, 'POST', '/api/admin/upload', { form: noFile })).status, 400);
    assert.equal((await call(A, 'POST', '/api/admin/upload', { body: { a: 1 } })).status, 415);
    const jpg = await call(A, 'POST', '/api/admin/upload', { form: f(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), 'a.jpg', 'image/jpeg') });
    assert.match(jpg.data.key, /\.jpg$/);
    assert.equal((await call(A, 'GET', jpg.data.url)).headers.get('content-type'), 'image/jpeg');
    const gif = await call(A, 'POST', '/api/admin/upload', { form: f(Buffer.from('GIF89a\x01\x00\x01\x00'), 'a.gif', 'image/gif') });
    assert.match(gif.data.key, /\.gif$/);
    const webp = await call(A, 'POST', '/api/admin/upload', { form: f(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]), 'a.webp', 'image/webp') });
    assert.match(webp.data.key, /\.webp$/);
  });
  await t('上傳：超過 5 MB 回 413（檔案本身、整個請求超過 6 MB 都擋）', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024 - PNG.length + 1)]); // 5MB + 1 byte
    assert.equal((await call(A, 'POST', '/api/admin/upload', { form: png('big.png', big) })).status, 413);
    const huge = Buffer.concat([PNG, Buffer.alloc(7 * 1024 * 1024)]); // Content-Length 超過 6MB，直接擋
    assert.equal((await call(A, 'POST', '/api/admin/upload', { form: png('huge.png', huge) })).status, 413);
    const edge = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024 - PNG.length)]); // 剛好 5MB 可通過
    assert.equal((await call(A, 'POST', '/api/admin/upload', { form: png('edge.png', edge) })).status, 200);
  });
  await t('/media：不合法 key、不存在、非 GET 都不會讀到東西', async () => {
    for (const p of ['/media/nope.png', '/media/u/2026/12/0123456789abcdef01234567.png', '/media/x.svg', '/media/..%2f..%2fx.png',
      '/media/UPPER.png', '/media/a.png/../b.png', '/media/']) {
      assert.equal((await call(A, 'GET', p)).status, 404, p);
    }
    assert.equal((await call(A, 'POST', '/media/' + key1)).status, 405);
  });

  await t('照片：建立／列出／修改／刪除；sort_order 小到大、同值 id 新到舊；刪除時同步刪 R2 檔', async () => {
    const mk = (o) => call(A, 'POST', '/api/admin/content/photos', { body: { category: 'build', ...o } });
    const up = async () => (await call(A, 'POST', '/api/admin/upload', { form: png() })).data.key;
    const k = [await up(), await up(), await up(), await up()];
    const p1 = (await mk({ title: 'P1', image_key: k[0] })).data.id;
    const p2 = (await mk({ title: 'P2', image_key: k[1] })).data.id;
    const p3 = (await mk({ title: 'P3', image_key: k[2], sort_order: 0, description: '說明' })).data.id;
    const p4 = (await mk({ title: 'P4 隱藏', image_key: k[3], visible: false })).data.id;
    const pub = (await call(A, 'GET', '/api/content')).data.photos;
    assert.deepEqual(pub.map((x) => x.title), ['P3', 'P2', 'P1']); // 全部 sort_order=0 → id 新到舊
    assert.deepEqual(pub[0], { id: p3, title: 'P3', category: 'build', url: '/media/' + k[2], description: '說明' });
    const adm = (await call(A, 'GET', '/api/admin/content/photos')).data.items;
    assert.equal(adm.length, 4); assert.equal(adm.find((x) => x.id === p1).url, '/media/' + k[0]); assert.equal(adm[0].image_key !== undefined, true);
    assert.equal((await call(A, 'PATCH', `/api/admin/content/photos/${p1}`, { body: { sort_order: -1 } })).status, 400);
    assert.equal((await call(A, 'PATCH', `/api/admin/content/photos/${p4}`, { body: { visible: true, category: 'team' } })).status, 200);
    assert.equal((await call(A, 'PATCH', `/api/admin/content/photos/${p4}`, { body: { category: 'party' } })).status, 400);
    assert.equal((await call(A, 'POST', '/api/admin/content/photos/reorder', { body: { ids: [p1, p2, p3, p4] } })).data.ok, true);
    assert.deepEqual((await call(A, 'GET', '/api/content')).data.photos.map((x) => x.title), ['P1', 'P2', 'P3', 'P4 隱藏']);
    // 必填與 key 檢查
    assert.equal((await mk({ title: 'x' })).status, 400);
    assert.equal((await mk({ title: 'x', image_key: 'u/2026/12/../../x.png' })).status, 400);
    assert.equal((await mk({ title: 'x', image_key: 'https://evil.example/a.png' })).status, 400);
    assert.equal((await mk({ title: 'x', category: 'nope', image_key: k[0] })).status, 400);
    // 換圖 → 舊檔刪除；刪記錄 → 檔案刪除
    assert.equal((await call(A, 'GET', '/media/' + k[0])).status, 200);
    const k5 = await up();
    assert.equal((await call(A, 'PATCH', `/api/admin/content/photos/${p1}`, { body: { image_key: k5 } })).status, 200);
    assert.equal((await call(A, 'GET', '/media/' + k[0])).status, 404);
    assert.equal((await call(A, 'GET', '/media/' + k5)).status, 200);
    assert.equal((await call(A, 'DELETE', `/api/admin/content/photos/${p1}`)).data.ok, true);
    assert.equal((await call(A, 'GET', '/media/' + k5)).status, 404);
    assert.equal((await call(A, 'DELETE', `/api/admin/content/photos/${p1}`)).status, 404);
    for (const id of [p2, p3, p4]) await call(A, 'DELETE', `/api/admin/content/photos/${id}`);
    assert.equal((await call(A, 'GET', '/media/' + k[1])).status, 404);
  });
  await t('贊助商：Logo 可設定，公開 API 回 /media/<key>；刪贊助商順手刪 Logo', async () => {
    const id = (await call(A, 'POST', '/api/admin/content/sponsors', { body: { name: '有 Logo', logo_key: key1 } })).data.id;
    const s = (await call(A, 'GET', '/api/content')).data.sponsors.find((x) => x.id === id);
    assert.equal(s.logo, '/media/' + key1);
    assert.equal((await call(A, 'GET', '/api/admin/content/sponsors')).data.items.find((x) => x.id === id).logo, '/media/' + key1);
    assert.equal((await call(A, 'GET', s.logo)).status, 200);
    await call(A, 'DELETE', `/api/admin/content/sponsors/${id}`);
    assert.equal((await call(A, 'GET', '/media/' + key1)).status, 404);
  });

  await t('設定：GET 含全部白名單 key；PUT 只更新有給的；空字串清除；公開 API 只回有值的', async () => {
    const g = (await call(A, 'GET', '/api/admin/settings')).data;
    assert.equal(g.ok, true);
    for (const k of ['contact_email', 'member_count', 'stat_schools', 'stat_students', 'stat_hours', 'social_instagram',
      'social_facebook', 'social_github', 'social_youtube', 'bank_name', 'bank_code', 'bank_account', 'bank_holder']) {
      assert.equal(g.settings[k], '', k);
    }
    assert.ok(Array.isArray(g.keys) && g.keys.length === 13 && g.keys[0].key && g.keys[0].label);
    const put = await call(A, 'PUT', '/api/admin/settings', { body: { settings: { contact_email: ' team@x.tw ', stat_schools: '11', social_github: 'https://github.com/frc10034', member_count: '20+' } } });
    assert.equal(put.data.ok, true);
    assert.deepEqual((await call(A, 'GET', '/api/content')).data.settings,
      { contact_email: 'team@x.tw', stat_schools: '11', social_github: 'https://github.com/frc10034', member_count: '20+' });
    await call(A, 'PUT', '/api/admin/settings', { body: { settings: { stat_schools: '12' } } }); // 其他不動
    const s2 = (await call(A, 'GET', '/api/admin/settings')).data.settings;
    assert.equal(s2.stat_schools, '12'); assert.equal(s2.contact_email, 'team@x.tw');
    await call(A, 'PUT', '/api/admin/settings', { body: { settings: { member_count: '', social_github: '' } } });
    assert.deepEqual((await call(A, 'GET', '/api/content')).data.settings, { contact_email: 'team@x.tw', stat_schools: '12' });
  });
  await t('設定：非白名單 key 400（整批不寫入）、非 http(s) 網址 400、過長／控制字元／格式錯 400', async () => {
    const put = (settings) => call(A, 'PUT', '/api/admin/settings', { body: { settings } });
    let r = await put({ stat_hours: '999', evil_key: 'x' });
    assert.equal(r.status, 400); assert.ok(r.data.fields.evil_key);
    assert.notEqual((await call(A, 'GET', '/api/admin/settings')).data.settings.stat_hours, '999');
    for (const url of ['javascript:alert(1)', 'ftp://x.y', 'data:text/html,hi', '//evil.example', 'github.com/x', 'https://']) {
      assert.equal((await put({ social_youtube: url })).status, 400, url);
    }
    assert.equal((await put({ social_youtube: 'http://youtube.com/c/x' })).status, 200);
    assert.equal((await put({ contact_email: 'a'.repeat(201) })).status, 400);
    assert.equal((await put({ contact_email: 'a\u0000b' })).status, 400);
    assert.equal((await put({ contact_email: ['x'] })).status, 400);
    assert.equal((await put({})).status, 400);
    assert.equal((await call(A, 'PUT', '/api/admin/settings', { body: { settings: 'x' } })).status, 400);
    assert.equal((await call(A, 'PUT', '/api/admin/settings', { body: { stat_hours: '1' } })).status, 400);
    await put({ social_youtube: '' });
  });
  await t('稽核：每個寫入都有 audit_log（create/update/delete/reorder/settings/upload）', async () => {
    const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '--persist-to', dirAdmin, '--json',
      '--command', 'SELECT action, target_table, actor_email FROM audit_log'], { cwd: ROOT, env: cleanEnv, encoding: 'utf8' });
    const rows = JSON.parse(out.slice(out.indexOf('[')))[0].results;
    const actions = new Set(rows.map((r) => r.action));
    for (const a of ['create:news', 'update:news', 'delete:news', 'create:sponsors', 'update:sponsors', 'delete:sponsors',
      'reorder:sponsors', 'create:photos', 'update:photos', 'delete:photos', 'reorder:photos', 'update:settings', 'upload']) {
      assert.ok(actions.has(a), a);
    }
    assert.ok(rows.every((r) => r.actor_email === 'boss@test.tw'));
  });
} finally {
  for (const w of workers) { try { await w.stop(); } catch { /* ignore */ } }
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\n全部通過：${pass} 組測試`);
