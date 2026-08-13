# PulseTrail

> **MOVE WITH PURPOSE** — 將日常移動化為可回顧的路線、可成長的里程與值得解鎖的成就。

PulseTrail 是一個以網頁為優先的 GPS 移動軌跡遊戲化應用。使用者可記錄通勤、步行或其他移動行程，查看距離、時間與速度，累積 XP、完成每日任務，並把經過隱私保護的行程匯出為社群圖片或 GPX 檔案。

## 核心功能

| 類別 | 功能 |
| --- | --- |
| 即時追蹤 | 使用瀏覽器 Geolocation API 記錄 GPS 點位，顯示距離、時間、平均／目前／最高速度。 |
| 地圖與道路吸附 | 以 Google Maps 顯示即時與歷史路徑，並嘗試將保存行程吸附至道路。 |
| 遊戲化 | 依真實移動資料計算 XP、等級、成就、每日任務與速度挑戰。 |
| 足跡回顧 | 瀏覽已收錄行程的地圖、摘要與個人累積統計。 |
| 隱私保護 | PNG 與 GPX 匯出固定移除起終點各 250 公尺；可額外建立跨行程生效的圓形手動遮罩。 |
| 社群分享 | 匯出含路線、距離、時間與平均速度成就卡的 PNG，支援 IG 限動 9:16、IG 貼文 4:5 與方形 1:1。 |
| 互通格式 | 下載符合 GPX 1.1 的遮罩後軌跡檔案。 |

## 技術架構

| 層級 | 技術 |
| --- | --- |
| 前端 | React 19、TypeScript、Vite、Tailwind CSS 4、TanStack Query、tRPC React。 |
| 後端 | Express 4、tRPC 11、Zod、Manus OAuth。 |
| 資料庫 | Drizzle ORM 與 MySQL/TiDB。 |
| 地圖 | Google Maps JavaScript API 與道路吸附服務。 |
| 測試 | Vitest、Testing Library 與 JSDOM。 |

## 快速開始

### 前置需求

請準備 Node.js 22+、pnpm，以及一個 MySQL 相容資料庫。地圖、登入與資料庫的正式環境憑證必須透過部署平台的密鑰管理機制提供；**請勿將 API 金鑰或 `.env` 檔案提交至儲存庫**。

```bash
pnpm install
pnpm dev
```

開發伺服器啟動後，請使用 HTTPS 環境開啟網站並允許定位權限。由於瀏覽器與行動作業系統的省電策略會限制背景定位，建議追蹤期間讓網頁保持在前景。

### 常用指令

```bash
pnpm dev       # 啟動本機開發伺服器
pnpm check     # 執行 TypeScript 型別檢查
pnpm test      # 執行 Vitest 測試
pnpm build     # 建置正式版本
pnpm db:push   # 產生並套用資料庫遷移
```

## 隱私設計

完整原始路徑只會保留在使用者的私人行程紀錄。任何 PNG 或 GPX 匯出皆會先移除起點與終點附近的座標，並套用使用者設定的圓形敏感區域遮罩；當路徑跨越遮罩區時，輸出會中斷而不會以直線連接兩端。這可降低住家、公司或常用出入口被反推的風險。

## 專案文件

- [產品需求文件（PRD）](./PRD.md)
- [使用指南](./USER_GUIDE.md)
- [驗證紀錄](./VALIDATION.md)
- [工作待辦](./todo.md)

## 專案結構

```text
client/       # React 使用者介面、地圖與匯出工具
server/       # tRPC 路由、資料存取與服務整合
drizzle/      # 資料表 schema 與遷移設定
shared/       # 遊戲規則與跨端型別
USER_GUIDE.md # 操作與隱私說明
PRD.md        # 產品需求文件
```

## 品質驗證

目前測試涵蓋 GPS 行程資料、遊戲化規則、PNG／GPX 匯出、端點與手動隱私遮罩、社群圖片比例、後端資料隔離，以及 Google Maps SDK 單次載入。提交變更前請執行：

```bash
pnpm check && pnpm test
```

## 授權

本專案採用 [MIT License](./LICENSE)；若尚未建立 `LICENSE` 檔案，請在首次公開發行前補上正式授權全文。
