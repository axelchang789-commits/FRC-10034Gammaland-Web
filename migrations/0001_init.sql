-- =====================================================================
-- Gammaland 官網 ── 資料庫結構 0001（Cloudflare D1 / SQLite）
-- 約定：時間一律存「UTC 的 ISO 8601 文字」（例 2026-12-09T08:30:00.000Z），
--       文字排序就等於時間先後。只存必要個資，不存 IP。
-- =====================================================================

-- 捐款回報：捐款人匯款後填寫，隊員核對帳目後把狀態改成 confirmed
CREATE TABLE IF NOT EXISTS donation_reports (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at     TEXT    NOT NULL,
  name           TEXT    NOT NULL,
  anonymous      INTEGER NOT NULL DEFAULT 0 CHECK (anonymous IN (0,1)),
  amount         INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 1000000),   -- 新台幣整數
  transfer_date  TEXT    NOT NULL,                                        -- YYYY-MM-DD
  last5          TEXT    NOT NULL CHECK (length(last5) = 5),              -- 帳號後五碼
  email          TEXT    NOT NULL,
  need_receipt   INTEGER NOT NULL DEFAULT 0 CHECK (need_receipt IN (0,1)),
  receipt_title  TEXT,
  public_thanks  INTEGER NOT NULL DEFAULT 0 CHECK (public_thanks IN (0,1)),
  consent_at     TEXT    NOT NULL,                                        -- 同意個資聲明的時間
  status         TEXT    NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','confirmed','rejected')),
  confirmed_by   TEXT,
  confirmed_at   TEXT,
  note           TEXT
);
-- 後台列表：依狀態篩選、依時間新到舊排序
CREATE INDEX IF NOT EXISTS idx_donation_status_created ON donation_reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donation_created ON donation_reports(created_at DESC);

-- 贊助洽詢
CREATE TABLE IF NOT EXISTS sponsor_inquiries (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at    TEXT NOT NULL,
  company       TEXT NOT NULL,
  tax_id        TEXT,                                  -- 統編（選填，8 碼）
  contact_name  TEXT NOT NULL,
  email         TEXT NOT NULL,
  phone         TEXT NOT NULL,
  tier          TEXT NOT NULL CHECK (tier IN ('cub','crystal','guardian','polar','undecided')),
  message       TEXT NOT NULL,
  consent_at    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','closed')),
  note          TEXT
);
CREATE INDEX IF NOT EXISTS idx_sponsor_status_created ON sponsor_inquiries(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sponsor_created ON sponsor_inquiries(created_at DESC);

-- 一般聯絡表單
CREATE TABLE IF NOT EXISTS contacts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at  TEXT NOT NULL,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  category    TEXT NOT NULL CHECK (category IN ('join','sponsor','media','other')),
  message     TEXT NOT NULL,
  consent_at  TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','done')),
  note        TEXT                                     -- 後台備註（需求清單未列，但後台要用）
);
CREATE INDEX IF NOT EXISTS idx_contacts_status_created ON contacts(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contacts_created ON contacts(created_at DESC);

-- 稽核紀錄：後台每個寫入（和匯出）動作都記一筆
CREATE TABLE IF NOT EXISTS audit_log (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at    TEXT NOT NULL,
  actor_email   TEXT NOT NULL,
  action        TEXT NOT NULL,
  target_table  TEXT NOT NULL,
  target_id     INTEGER
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);
