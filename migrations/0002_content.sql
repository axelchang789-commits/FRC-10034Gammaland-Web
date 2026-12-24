-- =====================================================================
-- Gammaland 官網 ── 資料庫結構 0002：後台可編輯內容（公告／贊助商／照片／網站設定）
-- 規格見 docs/CONTENT-API.md。時間一律存 UTC ISO 8601 文字。
-- 套用：npm run db:migrate:local ／ npx wrangler d1 migrations apply DB --remote
-- =====================================================================

-- 公告
CREATE TABLE IF NOT EXISTS news (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,
  date        TEXT    NOT NULL,                                   -- YYYY-MM-DD
  summary     TEXT    NOT NULL,
  content     TEXT    NOT NULL DEFAULT '',
  pinned      INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0,1)),
  published   INTEGER NOT NULL DEFAULT 1 CHECK (published IN (0,1)),
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_list ON news(published, pinned DESC, date DESC);

-- 贊助商
CREATE TABLE IF NOT EXISTS sponsors (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  logo_key    TEXT,                                               -- R2 key，可空
  url         TEXT,                                               -- 可空，須 http(s)
  tier        TEXT    NOT NULL DEFAULT 'undecided'
              CHECK (tier IN ('cub','crystal','guardian','polar','undecided')),
  amount      INTEGER CHECK (amount IS NULL OR amount >= 0),      -- 新台幣，可空
  visible     INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0,1)),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sponsors_list ON sponsors(visible, sort_order, id);

-- 活動照片
CREATE TABLE IF NOT EXISTS photos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,
  category    TEXT    NOT NULL CHECK (category IN ('competition','outreach','build','team')),
  image_key   TEXT    NOT NULL,                                   -- R2 key
  description TEXT    NOT NULL DEFAULT '',
  visible     INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0,1)),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_photos_list ON photos(visible, sort_order, id DESC);

-- 網站數字與聯絡資料（key 白名單由程式 src/content-validate.js 控制）
CREATE TABLE IF NOT EXISTS site_settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
