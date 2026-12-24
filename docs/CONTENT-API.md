# 內容管理 API 規格（後台可編輯公告／贊助商／照片／網站設定）

這份是前後端共用的約定。三個部分各自開發：**後端**（src/、migrations/）、**後台介面**（public/admin/content.*）、**公開網站**（public/js/content.js 與各頁）。

## 資料來源與備援
- 內容存在 D1（資料表見下），圖片存在 R2（bucket `gammaland-media`，binding `MEDIA`）。
- 公開網站讀 `GET /api/content`；讀不到（離線、預覽環境、API 壞掉）時，一律退回 `public/data.js` 的預設內容，頁面不能壞。
- 登入：沿用既有 Cloudflare Access ＋ `ADMIN_EMAILS`（可寫）／`VIEWER_EMAILS`（唯讀）。寫入需要 `admin` 角色，viewer 一律 403。寫入要同源檢查（沿用 `checkSameOrigin`）並寫 `audit_log`。

## 資料表（migrations/0002_content.sql）
```
news(id INTEGER PK AUTOINCREMENT, title TEXT NOT NULL, date TEXT NOT NULL /*YYYY-MM-DD*/, summary TEXT NOT NULL,
     content TEXT NOT NULL DEFAULT '', pinned INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 1,
     created_at TEXT NOT NULL, updated_at TEXT NOT NULL)
sponsors(id INTEGER PK AUTOINCREMENT, name TEXT NOT NULL, logo_key TEXT /*R2 key，可空*/, url TEXT /*可空，須 http(s)*/,
     tier TEXT NOT NULL DEFAULT 'undecided' CHECK(tier IN ('cub','crystal','guardian','polar','undecided')),
     amount INTEGER /*NT$，可空，>=0*/, visible INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL, updated_at TEXT NOT NULL)
photos(id INTEGER PK AUTOINCREMENT, title TEXT NOT NULL, category TEXT NOT NULL CHECK(category IN ('competition','outreach','build','team')),
     image_key TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', visible INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0,
     created_at TEXT NOT NULL, updated_at TEXT NOT NULL)
site_settings(key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)
```
贊助商 `tier` 沿用既有五個值（顯示名稱：cub=個人贊助、crystal=企業贊助、polar=首席贊助、undecided=其他、guardian 不使用）。

## site_settings 允許的 key（白名單，其餘一律 400）
`contact_email`, `member_count`（文字，如 `20+`）, `stat_schools`, `stat_students`, `stat_hours`（文字，如 `11`、`300+`、`150+`）,
`social_instagram`, `social_facebook`, `social_github`, `social_youtube`（需 http(s) 或空字串）,
`bank_name`, `bank_code`, `bank_account`, `bank_holder`。每個值最長 200 字，不得含控制字元；空字串＝清除（公開 API 就不回傳該 key，網站退回 data.js 預設）。

## 公開 API（不需登入）
`GET /api/content` → 200
```json
{ "ok": true,
  "news":     [ { "id": 1, "title": "", "date": "2026-12-01", "summary": "", "content": "", "pinned": false } ],
  "sponsors": [ { "id": 1, "name": "", "logo": "/media/<key>" , "url": "", "tier": "crystal", "amount": 50000 } ],
  "photos":   [ { "id": 1, "title": "", "category": "build", "url": "/media/<key>", "description": "" } ],
  "settings": { "contact_email": "...", "stat_schools": "11" }
}
```
- news：只回 `published=1`，排序：pinned 先、再 date 新到舊；最多 50 筆。
- sponsors：只回 `visible=1`；排序：amount 大到小（NULL 當 0）→ sort_order 小到大 → id；`logo`/`url`/`amount` 沒有時為 `null`。
- photos：只回 `visible=1`；排序：sort_order 小到大 → id 新到舊。
- settings：只含已設定且非空的 key。
- 回應標頭：`Cache-Control: public, max-age=60, stale-while-revalidate=300`。

`GET /media/<key>` → 從 R2 回圖片，`Content-Type` 由儲存的 contentType 決定，`Cache-Control: public, max-age=31536000, immutable`，加 `X-Content-Type-Options: nosniff`；key 只允許 `[a-z0-9/_-]+\.(png|jpg|webp|gif)`；不存在 404。

## 後台 API（`/api/admin/...`，需 Access；GET viewer 可讀，其餘需 admin）
| 方法 | 路徑 | 說明 |
|---|---|---|
| GET | `/api/admin/content/news`、`/sponsors`、`/photos` | 列出全部（含未發佈／隱藏），欄位為資料表原樣＋`logo`/`url` 組好的圖片網址；排序同公開 API 但包含隱藏項 |
| POST | 同上 | 建立，body 為 JSON（欄位見資料表，id／時間由伺服器產生）→ `{ok:true,id}` |
| PATCH | `/api/admin/content/{news\|sponsors\|photos}/:id` | 部分更新 → `{ok:true}`；找不到 404 |
| DELETE | `/api/admin/content/{news\|sponsors\|photos}/:id` | 刪除（若有圖片，同時刪 R2 檔）→ `{ok:true}` |
| POST | `/api/admin/content/{sponsors\|photos}/reorder` | body `{ids:[3,1,2]}` → 依序寫入 sort_order（0,1,2…） |
| GET | `/api/admin/settings` | `{ok:true,settings:{key:value...}}`（含全部白名單 key，未設定給空字串）與 `keys` 說明清單 |
| PUT | `/api/admin/settings` | body `{settings:{key:value}}`，只更新有給的 key |
| POST | `/api/admin/upload` | `multipart/form-data`，欄位 `file`（≤ 5 MB；只收 png／jpeg／webp／gif，用檔案開頭位元組驗證，不信任副檔名與 Content-Type；不收 SVG）→ `{ok:true,key:"…",url:"/media/…"}`；key 為伺服器隨機產生，如 `u/2026/12/<隨機>.jpg` |

驗證（伺服器端，前端也要做同樣檢查）：title/name 1–120 字、summary 1–300 字、content ≤ 5000 字、description ≤ 300 字、date 必須是有效 `YYYY-MM-DD`、url 必須 `http://` 或 `https://` 且 ≤ 300 字、amount 為 0–100000000 的整數或 null、tier／category 在列舉內。所有文字存入前去控制字元、trim。輸出給前端的字串一律由前端用 textContent 渲染（不可 innerHTML）。
