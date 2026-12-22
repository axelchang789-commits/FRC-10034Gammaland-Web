// Gammaland Worker 入口：
//  /api/donation-report 等公開表單 → public-api.js
//  /api/admin/*、/admin/*          → 先驗證 Cloudflare Access，再進後台
//  其餘                            → 靜態檔（ASSETS）
import { ApiError, errorResponse, json, withSecurity } from './util.js';
import { getAdmin } from './access.js';
import * as pub from './public-api.js';
import * as adm from './admin-api.js';

const PUBLIC_ROUTES = {
  '/api/donation-report': pub.donationReport,
  '/api/sponsor-inquiry': pub.sponsorInquiry,
  '/api/contact': pub.contact,
};

const ADMIN_RE = /^\/api\/admin\/(donation-reports|sponsor-inquiries|contacts)(?:\/(\d{1,9})|(\.csv))?$/;

// 同源檢查：後台寫入必須來自本站（防 CSRF）。CORS 預設只同源，不送 Access-Control-* 標頭。
function checkSameOrigin(request, url) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) throw new ApiError(403, '沒有權限');
}

async function handleAdminApi(request, env, url) {
  const path = url.pathname;
  const admin = await getAdmin(request, env);
  const method = request.method;
  if (method !== 'GET') checkSameOrigin(request, url);

  if (path === '/api/admin/me' && method === 'GET') return json({ ok: true, email: admin.email, role: admin.role });
  if (path === '/api/admin/summary' && method === 'GET') return adm.summary({ env });

  const m = ADMIN_RE.exec(path);
  if (!m) throw new ApiError(404, '找不到資料');
  const res = adm.RESOURCES[m[1]];
  const ctx = { request, env, url, admin };
  if (m[3] && method === 'GET') return adm.exportCsv(res, ctx);
  if (m[2] === undefined && !m[3] && method === 'GET') return adm.list(res, ctx);
  if (m[2] !== undefined && method === 'PATCH') return adm.patch(res, { ...ctx, id: Number(m[2]) });
  throw new ApiError(405, '不支援的操作');
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path.startsWith('/api/admin/')) return handleAdminApi(request, env, url);

  if (path === '/admin' || path.startsWith('/admin/')) {
    await getAdmin(request, env); // 沒通過 → 401/403
    if (path === '/admin') return Response.redirect(url.origin + '/admin/', 302);
    return env.ASSETS.fetch(request);
  }

  const handler = PUBLIC_ROUTES[path];
  if (handler) {
    if (request.method !== 'POST') throw new ApiError(405, '不支援的操作');
    return handler(request, env);
  }
  if (path.startsWith('/api/')) throw new ApiError(404, '找不到資料');
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    let response;
    try {
      response = await route(request, env);
    } catch (e) {
      if (e instanceof ApiError) {
        // 後台頁面（非 /api/）的 401/403 回純文字，不洩漏細節
        response = path.startsWith('/api/') ? errorResponse(e)
          : new Response(e.status === 401 ? 'Unauthorized' : e.status === 403 ? 'Forbidden' : 'Error', { status: e.status });
        if (e.status === 405 && path.startsWith('/api/') && !path.startsWith('/api/admin/')) response.headers.set('Allow', 'POST');
      } else {
        console.error('unhandled error:', e && e.message);
        response = json({ ok: false, error: '伺服器發生錯誤，請稍後再試' }, 500);
      }
    }
    return withSecurity(response, path);
  },
};
