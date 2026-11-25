# care-home-liff

長照輔助系統「沙箱（Sandplay for Elder Care）」的 LINE LIFF 前端，以 Vue 3 + Vite 開發並部署於 Vercel，為 2026 LINE AI 創新創業競賽決賽入圍作品（兩人團隊，本倉庫僅包含前端程式碼；Bot 後端由隊友以 Python Flask 實作，雙方共用 Supabase）。

## 功能與路由

本專案將三支 LIFF App 整合於同一套 Vue 3 SPA，依環境變數切換對應的 LINE LIFF ID：

| 身分 / LIFF | 路由 | 頁面 | 說明 |
| --- | --- | --- | --- |
| 家人端 (`family`) | `/` | `Dashboard.vue` | 當日血壓摘要、心情關鍵字、待追蹤事件、今日提醒 |
| 家人端 (`family`) | `/bp` | `BpTrend.vue` | 血壓折線圖（Chart.js）與區間狀態標示 |
| 家人端 (`family`) | `/heatmap` | `ChatHeatmap.vue` | 7 欄 CSS Grid 對話熱度與心情月曆、單日詳情 |
| 家人端 (`family`) | `/events` | `PendingEvents.vue` | 待處理事件清單與狀態更新（Optimistic UI） |
| 家人端 (`family`) | `/reminders` | `Reminders.vue` | 提醒排程月曆與新增 / 編輯 / 刪除 |
| 家人端 (`family`) | `/bindings` | `Bindings.vue` | 已綁定長輩管理與解除綁定 |
| 老人端 (`sos`) | `/sos` | `SosElder.vue` | 5 秒可取消倒數求救、並行 GPS 擷取、119 備援撥號 |
| 老人端 (`hospital`) | `/hospitals` | `Hospitals.vue` | 常用地點管理（最多 3 筆：住家 / 醫院 / 其他）與附近醫院查詢 |

`/go-hospital` 保留重導向至 `/hospitals`，以相容舊版 Rich Menu 設定。

## 專案結構

```text
src/
├── components/
│   ├── ElderSwitcher.vue       # 多長輩切換元件
│   └── HospitalEditModal.vue   # 常去地點新增 / 編輯視窗（含 Nominatim 搜尋）
├── composables/
│   ├── useApi.js               # REST API 封裝（/liff/* 與 /api/sos/*）
│   ├── useChatHeatmap.js       # 對話熱度月曆資料處理
│   ├── useElder.js             # 依 LINE profile 反查與快取 elder_id
│   ├── useLiff.js              # LIFF 初始化與三組 LIFF ID 切換
│   └── useNominatim.js         # OpenStreetMap Nominatim 台灣地點搜尋
├── router/
│   └── index.js                # 路由與分頁標題設定
└── views/                      # 8 個主要頁面
```

## 實作筆記

- **三組 LIFF 切換 (`useLiff.js`)**：將家人端、老人 SOS、老人常去地點拆成獨立 LIFF App，各自搭配不同 Rich Menu 入口，避免長輩誤開家人設定頁。
- **SOS 狀態機 (`SosElder.vue`)**：以單一 `state` 管理 `resolving`、`countdown`、`sending`、`sent`、`cancelled`、`failed`、`wrong-role` 七種狀態；觸發前先透過 `/liff/my-elder` 驗證身分為長輩，倒數 5 秒期間同步呼叫 `navigator.geolocation` 擷取座標，避免誤觸也不拖慢發送。
- **月曆與時區處理 (`ChatHeatmap.vue` / `Reminders.vue`)**：以 7 欄 CSS Grid 實作月曆並共用樣式；後端 `scheduled_at` 統一存 UTC，前端顯示與定位皆轉為 `+08:00`。
- **地點搜尋 (`Hospitals.vue` / `useNominatim.js`)**：串接免金鑰的 OpenStreetMap Nominatim（限定 `countrycodes=tw`），並使用 `AbortController` 取消過時請求，避免快速輸入造成競態。

## 技術棧

- Vue 3 (Composition API) / Vue Router 4 / Vite 5
- `@line/liff` v2
- Chart.js (`vue-chartjs`) / Phosphor Icons (`@phosphor-icons/vue`)
- Vercel（搭配 `vercel.json` 處理 SPA history mode rewrite）

## 本機啟動

```bash
npm install
cp .env.example .env
npm run dev
```

### 環境變數

| 變數名稱 | 說明 |
| --- | --- |
| `VITE_LIFF_ID_FAMILY` | 家人端 LIFF App ID（`/`） |
| `VITE_LIFF_ID_SOS` | 老人端 SOS LIFF App ID（`/sos`） |
| `VITE_LIFF_ID_HOSPITAL` | 老人端常去地點 LIFF App ID（`/hospitals`） |
| `VITE_API_BASE_URL` | Bot 後端 API 網址 |
| `VITE_DEMO_ELDER_ID` | 選填，本機測試尚未綁定長輩時的預設 `elder_id` |

部署至 Vercel 時，需於專案的 Environment Variables 補上上述 `VITE_*` 設定。

## 授權與素材出處

- 圖示：[Phosphor Icons](https://phosphoricons.com/)（MIT License）
- Dashboard 底圖：[Unsplash](https://unsplash.com/photos/k1-bP44Ds28)
