# Gammaland 後端說明（給新手）

後端 = 一支 Cloudflare Worker（`src/worker.js`）+ 一個 D1 資料庫。它做三件事：
1. 接收網站三張表單（捐款回報、贊助洽詢、聯絡我們）並存進資料庫。
2. 提供隊員專用後台（`/admin/`），用來看資料、改狀態、下載 CSV。
3. 其他網址直接送出 `public/` 裡的靜態網頁。

```
wrangler.jsonc        Cloudflare 設定（不含密鑰）
migrations/0001_init.sql   資料表
src/worker.js         入口與路由
src/validate.js       欄位驗證、CSV、限流（純函式，可離線測試）
src/access.js         Cloudflare Access 驗證與角色
src/public-api.js     三個公開表單 API
src/admin-api.js      後台 API
public/admin/         後台頁面（index / donations / inquiries / contacts）
scripts/verify-api.mjs  離線測試（npm test）
```

## 1. 事前準備
- 安裝 Node.js 20 以上、有 Cloudflare 帳號。
- 在專案資料夾執行 `npm install`，然後 `npx wrangler login`。

## 2. 建立 D1 資料庫
```bash
npx wrangler d1 create gammaland-db
```
畫面會印出 `database_id`（一串 UUID）。打開 `wrangler.jsonc`，把
`"database_id": "REPLACE_WITH_REAL_DATABASE_ID"` 換成它。（id 不是密鑰，可以上傳 GitHub。）

## 3. 套用 migration（建立資料表）
```bash
npm run db:migrate:local    # 本機測試用資料庫
npm run db:migrate:remote   # Cloudflare 上的正式資料庫
```
以後新增資料表時，在 `migrations/` 新增 `0002_xxx.sql`，再執行同樣指令。

## 4. 本機啟動
1. `cp .dev.vars.example .dev.vars`，用編輯器改成自己的 email（`.dev.vars` 不可上傳 GitHub）。
2. `npm run db:migrate:local`
3. `npm run dev`，開 `http://localhost:8787`。
4. 本機沒有 Cloudflare Access，所以靠 `.dev.vars` 裡的 `ENVIRONMENT=dev` 與 `DEV_ADMIN_EMAIL` 代替登入，直接開 `http://localhost:8787/admin/`。**正式環境會忽略 DEV_ADMIN_EMAIL**。
5. 離線測試驗證邏輯：`npm test`。

試打 API：
```bash
curl -X POST http://localhost:8787/api/contact -H "Content-Type: application/json" \
  -d '{"name":"小華","email":"h@w.tw","category":"join","message":"我想加入","consent":true}'
```
成功回 `{"ok":true}`；失敗回 `{"ok":false,"error":"…","fields":{"欄位":"錯誤"}}`（400 驗證、429 太頻繁、413 太大、415 格式不對、500 伺服器錯誤）。

## 5. 部署
```bash
npx wrangler deploy
```
第一次部署後 Cloudflare 會給你 `https://gammaland.<帳號>.workers.dev`。如果用 GitHub 連動自動部署，Worker 名稱要和 `wrangler.jsonc` 的 `name` 一致。

## 6. 設定環境變數（後台名單）
Cloudflare 後台 → Workers & Pages → gammaland → Settings → Variables and Secrets，新增：

| 名稱 | 內容 |
|---|---|
| `ADMIN_EMAILS` | 可編輯的隊員 email，逗號分隔，例 `a@x.com,b@y.com` |
| `VIEWER_EMAILS` | 只能看的 email（可留空） |
| `CF_ACCESS_TEAM_DOMAIN` | 例 `myteam.cloudflareaccess.com`（見下一節） |
| `CF_ACCESS_AUD` | Access 應用程式的 AUD tag（見下一節） |
| `RATE_SALT`（選填） | 隨便一串亂碼，限流雜湊用 |

不要設 `ENVIRONMENT=dev` 或 `DEV_ADMIN_EMAIL`（預設 `ENVIRONMENT=production`）。`wrangler.jsonc` 已設 `keep_vars`，部署不會洗掉後台設的變數。

## 7. 設定 Cloudflare Access（後台登入）
Access 負責「這個人是誰」，Worker 再檢查 email 在不在名單裡。
1. Cloudflare Dashboard → **Zero Trust**（第一次要選團隊名稱，這就是 `myteam.cloudflareaccess.com` 的 `myteam`；方案選 Free，50 人內免費）。
2. **Access → Applications → Add an application → Self-hosted**。
3. Application domain 新增**兩條**路徑（同一個網站網域）：`你的網域/admin/*` 與 `你的網域/api/admin/*`。（用 workers.dev 網址也可以，但自訂網域較穩。）
4. **Policy**：Action 選 Allow，Include 選 *Emails*，填入隊員 email。Login method 用 **One-time PIN**（一次性驗證碼寄到信箱），不用設定 OAuth。
5. 儲存後打開該應用程式，複製 **Application Audience (AUD) Tag**，填進 `CF_ACCESS_AUD`。
6. 團隊網域填進 `CF_ACCESS_TEAM_DOMAIN`。
7. 測試：用無痕視窗開 `/admin/`，應先出現 Access 輸入 email 的畫面，收到驗證碼後進入後台。
> 即使 Access 設定錯誤，Worker 仍會驗證 JWT，沒有有效 Access 憑證一律回 401；email 不在名單回 403。

## 8. 後台功能與資料安全
- 三個列表頁：搜尋、狀態篩選、換頁（20 筆）、改狀態、寫備註、下載 CSV。`VIEWER_EMAILS` 的人只能看與下載。
- 每個寫入與 CSV 匯出都寫入 `audit_log`（誰、何時、做了什麼）。
- CSV 開頭是 `= + - @` 的欄位會自動加單引號（防 Excel 公式注入），檔案含 BOM，Excel 可直接開中文。
- 前端顯示一律用 `textContent`；SQL 一律 `prepare().bind()`。
- 不儲存 IP。限流只在記憶體暫存「IP 雜湊＋路徑」。

## 9. 已知限制
- **限流是記憶體版**：每個 Worker 實例各自計數（預設同 IP 每分鐘 5 次、每個 API 分開算），重啟歸零；只擋基本濫用。要更嚴格請改用 Cloudflare 的 WAF Rate Limiting 規則。
- 靜態網頁（非 `/api`、`/admin`）不會經過 Worker，所以不會有 Worker 加的安全標頭；要補請在 `public/_headers` 設定（見下）。
- CSP 暫時允許行內樣式（`style-src 'unsafe-inline'`）；腳本只允許本站。若前台要載入外部字型或腳本，需調整 `src/util.js` 的 CSP。
- 本專案沒有寄信功能，收到表單需要隊員自己看後台。

`public/_headers` 範例：
```
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
```

## 10. 常見錯誤
| 現象 | 原因／處理 |
|---|---|
| `no such table: donation_reports` | 沒套 migration：`npm run db:migrate:local`（或 remote） |
| 部署時 database_id 錯誤 | 沒把 `wrangler d1 create` 印出的 id 填進 `wrangler.jsonc` |
| 後台一直 401 | Access 沒保護到這個網域／路徑、`CF_ACCESS_TEAM_DOMAIN` 或 `CF_ACCESS_AUD` 填錯、本機忘了 `ENVIRONMENT=dev` |
| 後台 403 | 登入的 email 不在 `ADMIN_EMAILS` / `VIEWER_EMAILS`（要小寫比對，逗號分隔） |
| 改狀態失敗 403 | 該帳號是唯讀，或請求不是來自本站（Origin 不符） |
| 表單回 415 | 沒送 `Content-Type: application/json` |
| 表單回 429 | 同一個網路 1 分鐘內送太多次 |
| 本機改了 `.dev.vars` 沒生效 | 重新啟動 `npm run dev` |
