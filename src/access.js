// Cloudflare Access 驗證：檢查 Cf-Access-Jwt-Assertion（RS256），取得登入者 email 與角色。
import { ApiError } from './util.js';
import { parseEmailList } from './validate.js';

const b64urlToBytes = (s) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
const decodeJson = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

// 公鑰快取（每個 isolate 一份）：1 小時；kid 找不到時最多每 60 秒重抓一次
let jwksCache = { team: '', keys: [], at: 0, tried: 0 };

async function getKeys(team, fetchFn, now, force) {
  const fresh = jwksCache.team === team && now - jwksCache.at < 3600_000 && jwksCache.keys.length;
  if (fresh && !force) return jwksCache.keys;
  if (force && jwksCache.team === team && now - jwksCache.tried < 60_000) return jwksCache.keys;
  jwksCache.tried = now;
  const res = await fetchFn(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('certs status ' + res.status);
  const data = await res.json();
  jwksCache = { team, keys: data.keys || [], at: now, tried: now };
  return jwksCache.keys;
}

export function _resetJwksCache() { jwksCache = { team: '', keys: [], at: 0, tried: 0 }; }

/**
 * 驗證 JWT；成功回傳 payload，失敗丟 Error（外層一律轉成 401，不洩漏原因）。
 * fetchFn、now 可注入以便測試。
 */
export async function verifyAccessJwt(token, env, { fetchFn = fetch, now = Date.now() } = {}) {
  const team = String(env.CF_ACCESS_TEAM_DOMAIN || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const aud = env.CF_ACCESS_AUD;
  if (!team || !aud) throw new Error('access not configured');
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3) throw new Error('format');
  const header = decodeJson(parts[0]);
  const payload = decodeJson(parts[1]);
  if (header.alg !== 'RS256' || !header.kid) throw new Error('alg');

  let keys = await getKeys(team, fetchFn, now, false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) { keys = await getKeys(team, fetchFn, now, true); jwk = keys.find((k) => k.kid === header.kid); }
  if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]),
    new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) throw new Error('signature');

  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(aud)) throw new Error('aud');
  if (typeof payload.exp !== 'number' || payload.exp * 1000 < now - 30_000) throw new Error('exp');
  if (typeof payload.nbf === 'number' && payload.nbf * 1000 > now + 30_000) throw new Error('nbf');
  if (payload.iss !== `https://${team}`) throw new Error('iss');
  if (typeof payload.email !== 'string' || !payload.email.includes('@')) throw new Error('email');
  return payload;
}

/** 依名單決定角色：'admin'（可寫入）、'viewer'（只能看）、null（不允許）。 */
export function roleFor(email, env) {
  const e = String(email || '').toLowerCase();
  if (parseEmailList(env.ADMIN_EMAILS).includes(e)) return 'admin';
  if (parseEmailList(env.VIEWER_EMAILS).includes(e)) return 'viewer';
  return null;
}

/** 取得目前後台使用者 { email, role }；沒通過一律 401／403（訊息固定，不洩漏細節）。 */
export async function getAdmin(request, env, opts) {
  let email = null;
  // 本機開發捷徑：只有 ENVIRONMENT=dev 才生效，正式環境一律忽略
  if (env.ENVIRONMENT === 'dev' && env.DEV_ADMIN_EMAIL) {
    email = String(env.DEV_ADMIN_EMAIL).toLowerCase();
  } else {
    const token = request.headers.get('Cf-Access-Jwt-Assertion');
    if (!token) throw new ApiError(401, '未登入');
    try {
      email = String((await verifyAccessJwt(token, env, opts)).email).toLowerCase();
    } catch (e) {
      console.warn('access verify failed:', e && e.message);
      throw new ApiError(401, '未登入');
    }
  }
  const role = roleFor(email, env);
  if (!role) throw new ApiError(403, '沒有權限');
  return { email, role };
}
