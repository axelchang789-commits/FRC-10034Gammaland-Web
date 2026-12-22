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

console.log(`\n全部通過：${pass} 組測試`);
