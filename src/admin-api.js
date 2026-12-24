// 後台 API（只給隊員）：列表、更新狀態／備註、CSV 匯出、總覽。每個寫入都寫 audit_log。
import { ApiError, json, nowIso, readJson } from './util.js';
import { likeEscape, toCsv } from './validate.js';

const PAGE_SIZE = 20;

// 三種資料的設定：資料表、可篩選狀態、搜尋欄位、CSV 欄位
const RESOURCES = {
  'donation-reports': {
    table: 'donation_reports',
    statuses: ['pending', 'confirmed', 'rejected'],
    search: ['name', 'email', 'last5', 'receipt_title'],
    csv: [
      ['id', 'ID'], ['created_at', '填寫時間'], ['name', '姓名'], ['anonymous', '匿名'], ['amount', '金額'],
      ['transfer_date', '匯款日'], ['last5', '帳號後五碼'], ['email', 'Email'], ['need_receipt', '需要收據'],
      ['receipt_title', '收據抬頭'], ['public_thanks', '公開致謝'], ['consent_at', '同意時間'], ['status', '狀態'],
      ['confirmed_by', '確認者'], ['confirmed_at', '確認時間'], ['note', '備註'],
    ],
  },
  'sponsor-inquiries': {
    table: 'sponsor_inquiries',
    statuses: ['new', 'contacted', 'closed'],
    search: ['company', 'contact_name', 'email', 'tax_id'],
    csv: [
      ['id', 'ID'], ['created_at', '填寫時間'], ['company', '公司'], ['tax_id', '統編'], ['contact_name', '聯絡人'],
      ['email', 'Email'], ['phone', '電話'], ['tier', '方案'], ['message', '訊息'], ['status', '狀態'], ['note', '備註'],
    ],
  },
  contacts: {
    table: 'contacts',
    statuses: ['new', 'done'],
    search: ['name', 'email', 'message'],
    csv: [
      ['id', 'ID'], ['created_at', '填寫時間'], ['name', '姓名'], ['email', 'Email'], ['category', '類別'],
      ['message', '訊息'], ['status', '狀態'], ['note', '備註'],
    ],
  },
};

export function requireWrite(admin) {
  if (admin.role !== 'admin') throw new ApiError(403, '沒有權限');
}

// 組 WHERE：status、q 都用 bind 參數；table／欄位名稱來自上方固定設定，不吃使用者輸入
function buildWhere(res, url) {
  const where = [], args = [];
  const status = url.searchParams.get('status') || '';
  if (status) {
    if (!res.statuses.includes(status)) throw new ApiError(400, '狀態參數不正確');
    where.push('status = ?'); args.push(status);
  }
  const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
  if (q) {
    where.push('(' + res.search.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ') + ')');
    for (let i = 0; i < res.search.length; i++) args.push('%' + likeEscape(q) + '%');
  }
  return { sql: where.length ? 'WHERE ' + where.join(' AND ') : '', args };
}

export async function audit(db, admin, action, table, id) {
  await db.prepare('INSERT INTO audit_log (created_at, actor_email, action, target_table, target_id) VALUES (?,?,?,?,?)')
    .bind(nowIso(), admin.email, action, table, id ?? null).run();
}

export async function list(res, { env, url }) {
  const { sql, args } = buildWhere(res, url);
  const page = Math.max(1, Math.min(10000, parseInt(url.searchParams.get('page') || '1', 10) || 1));
  const total = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${res.table} ${sql}`).bind(...args).first()).n;
  const { results } = await env.DB.prepare(
    `SELECT * FROM ${res.table} ${sql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
  ).bind(...args, PAGE_SIZE, (page - 1) * PAGE_SIZE).all();
  return json({ ok: true, items: results, page, pageSize: PAGE_SIZE, total });
}

export async function patch(res, { request, env, admin, id }) {
  requireWrite(admin);
  const body = await readJson(request, 4096);
  const sets = [], args = [];
  let action = 'update';
  if (body.status !== undefined) {
    if (!res.statuses.includes(body.status)) throw new ApiError(400, '狀態不正確');
    sets.push('status = ?'); args.push(body.status);
    action = 'update_status:' + body.status;
    if (res.table === 'donation_reports') {
      if (body.status === 'confirmed') { sets.push('confirmed_by = ?', 'confirmed_at = ?'); args.push(admin.email, nowIso()); }
      else { sets.push('confirmed_by = NULL', 'confirmed_at = NULL'); }
    }
  }
  if (body.note !== undefined) {
    if (typeof body.note !== 'string' || body.note.length > 500) throw new ApiError(400, '備註不可超過 500 字');
    sets.push('note = ?'); args.push(body.note.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim() || null);
    if (body.status === undefined) action = 'update_note';
  }
  if (!sets.length) throw new ApiError(400, '沒有要更新的欄位');
  const r = await env.DB.prepare(`UPDATE ${res.table} SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run();
  if (!r.meta || r.meta.changes < 1) throw new ApiError(404, '找不到資料');
  await audit(env.DB, admin, action, res.table, id);
  return json({ ok: true });
}

export async function exportCsv(res, { env, url, admin }) {
  const { sql, args } = buildWhere(res, url);
  const { results } = await env.DB.prepare(`SELECT * FROM ${res.table} ${sql} ORDER BY created_at DESC, id DESC LIMIT 5000`)
    .bind(...args).all();
  await audit(env.DB, admin, 'export_csv', res.table, null); // 匯出含個資，也記錄
  const csv = toCsv(res.csv.map(([key, label]) => ({ key, label })), results);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${res.table}-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}

export async function summary({ env }) {
  const out = {};
  for (const [name, res] of Object.entries(RESOURCES)) {
    const { results } = await env.DB.prepare(`SELECT status, COUNT(*) AS n FROM ${res.table} GROUP BY status`).all();
    out[name] = Object.fromEntries(res.statuses.map((s) => [s, 0]));
    for (const r of results) out[name][r.status] = r.n;
  }
  const sum = await env.DB.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM donation_reports WHERE status='confirmed'").first();
  out.confirmedAmount = sum.s;
  return json({ ok: true, summary: out });
}

export { RESOURCES };
