// 公開表單 API：POST /api/donation-report、/api/sponsor-inquiry、/api/contact
import { ApiError, json, nowIso, readJson, sha256Hex } from './util.js';
import { isHoneypot, rateLimit, validateContact, validateDonation, validateSponsor } from './validate.js';

// 限流用記憶體 Map：只存「IP 雜湊＋路徑」，不存完整 IP，也不寫進資料庫。
// 限制：每個 Worker isolate 各自計數（流量大時會有多個），所以是「基本擋濫用」而非精確限流。
const limiterStore = new Map();
const LIMIT_PER_MIN = 5;

async function guard(request, env, path) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const key = (await sha256Hex((env.RATE_SALT || 'gammaland') + '|' + ip)).slice(0, 24) + '|' + path;
  if (!rateLimit(limiterStore, key, { limit: LIMIT_PER_MIN })) {
    throw new ApiError(429, '送出太頻繁，請稍後再試');
  }
}

// 通用處理：驗證 → 蜜罐 → 寫入
function makeHandler(path, validate, insert) {
  return async function handler(request, env) {
    await guard(request, env, path);
    const body = await readJson(request);
    if (isHoneypot(body)) return json({ ok: true }); // 機器人：假裝成功，不寫入
    const v = validate(body);
    if (!v.ok) throw new ApiError(400, '資料有誤，請檢查標示的欄位', v.fields);
    const now = nowIso();
    try {
      await insert(env.DB, v.value, now); // 全部使用 prepare().bind()，不拼接 SQL
    } catch (e) {
      console.error('db insert failed:', path, e && e.message);
      throw new ApiError(500, '伺服器發生錯誤，請稍後再試');
    }
    return json({ ok: true });
  };
}

export const donationReport = makeHandler('/api/donation-report', validateDonation, (db, v, now) =>
  db.prepare(
    `INSERT INTO donation_reports
     (created_at, name, anonymous, amount, transfer_date, last5, email, need_receipt, receipt_title, public_thanks, consent_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
  ).bind(now, v.name, +v.anonymous, v.amount, v.transferDate, v.last5, v.email, +v.needReceipt,
    v.receiptTitle || null, +v.publicThanks, now).run());

export const sponsorInquiry = makeHandler('/api/sponsor-inquiry', validateSponsor, (db, v, now) =>
  db.prepare(
    `INSERT INTO sponsor_inquiries
     (created_at, company, tax_id, contact_name, email, phone, tier, message, consent_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
  ).bind(now, v.company, v.taxId || null, v.contactName, v.email, v.phone, v.tier, v.message, now).run());

export const contact = makeHandler('/api/contact', validateContact, (db, v, now) =>
  db.prepare(
    `INSERT INTO contacts (created_at, name, email, category, message, consent_at) VALUES (?,?,?,?,?,?)`,
  ).bind(now, v.name, v.email, v.category, v.message, now).run());

export const _limiterStore = limiterStore;
