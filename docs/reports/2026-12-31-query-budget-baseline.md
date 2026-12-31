# PulseTrail｜不必讀全部 GPS 資料也能給出進度

2026-12-31 · Leejarsight · PRD v1.0 準則下的獨立候選研究  
實際倉庫：jokersosmart/pulsetrail，固定 main `2913077ac21af087252dffb072cc1e92fcffb37f`。本輪無 open PR/issue。沒有正式認領、沒有修改或部署產品、沒有讀取真人 GPS、沒有連正式資料庫或外部服務。

## 一句話
每次收錄行程時，程式只是想知道「做過幾次、今天累積多少距離和最高速度、有幾天連續記錄」，卻從資料庫讀出最多 5,000 筆完整路線，再在程式裡把資料丟掉。這個成本是不必要的，隱私風險也隨讀取原始路線而增加。應將「計算進度」與「取出地圖軌跡」分開，保留真正看歷程和地圖畫面需要的完整私人資料。

## 第一性原理與現況證據
- [PRD v1.0](https://github.com/jokersosmart/pulsetrail/blob/2913077ac21af087252dffb072cc1e92fcffb37f/PRD.md) 4.3 真實行程推導 XP、每日任務、成就；4.4 私人原始軌跡完整，分享遮罩；5. 所有資料以登入使用者隔離；6. 保護隱私和測試。
- [tracker.ts 160–178](https://github.com/jokersosmart/pulsetrail/blob/2913077ac21af087252dffb072cc1e92fcffb37f/server/routers/tracker.ts#L160-L178) 呼叫 getRecentJourneys(user,5000) 只使用 length，getUserJourneysForDate 只使用 distanceMeters / maxSpeedKmhX100，getUserActivityDates 對 dates 去重後算 streak。
- [db.ts 93–140](https://github.com/jokersosmart/pulsetrail/blob/2913077ac21af087252dffb072cc1e92fcffb37f/server/db.ts#L93-L140) 前兩個查詢 `select()` 拿全欄；[schema.ts](https://github.com/jokersosmart/pulsetrail/blob/2913077ac21af087252dffb072cc1e92fcffb37f/drizzle/schema.ts) 包含 rawPathJson/snappedPathJson。
- [game.ts 105–145](https://github.com/jokersosmart/pulsetrail/blob/2913077ac21af087252dffb072cc1e92fcffb37f/shared/game.ts#L105-L145) journeyCount 只影響 first_trace >=1；getDateStreak 已在 JS 去重並依日期排序。這次故意維持原 count 5000 上限，不偷偷修成無限總數。
- 實際產品是 MySQL/Drizzle，不是已證明 Cloudflare D1。資料庫及網路用量需另建實際預算；這不是宣稱帳單已下降。

## 選項、取捨與推薦
原方案一次拿全部資料，優點是程式端有所有欄位，缺點是徒增資料庫結果傳輸、解析、記憶體、暴露面。候選把三個讀取分開：`SELECT DISTINCT activityDate`、當日 `SUM(distanceMeters), MAX(maxSpeedKmhX100)`、有界 `COUNT(*)`（limit 5000）；原有使用者條件、日期條件與 empty 結果保留。三個 query 仍為三個，沒有假稱 query 次數減少。整個 dashboard/historical view 未改，顯示地圖仍需使用原本 private query；遷移時必須辨識所有呼叫者，不能替換共同的 getRecentJourneys 契約。另設聚合函式與單一責任的 profile/mission 查詢，以可獨立驗收的小卡承接。實際 MySQL SUM/COUNT 可能回傳字串或 decimal、數值範圍及交易一致性需 Gate；原本 XP 發放競爭／重放語意不得因優化而變成錯誤授權或雙記帳。

## 實驗：真 SQLite，合成資料，54/54 判準
用固定原始碼四檔 SHA 驗證需求，實際 Python 3.12 / SQLite 3.55.0 記憶體資料庫、與 schema 同樣的 userId/date index 與 userId/session unique index。以人工合成0、1、200、1000、5200筆行程（最多100個假座標點、部分有同樣的 snapped path），另一個 synthetic user 使用相同日期和高指標以檢查 tenant 隔離。逐案驗日期集合、streak、cap count、當天距離／速度、兩種任務百分比、first achievement、跨使用者，共 6×9=54。正例和空／無此日／非連續天／超上限全部同結果。
 
| 案例 | 原始結果列數→候選 | 原生 SQL 結果轉 JSON 字節（不是 DB 真實 wire／計費） | warm p50 query/fetch 毫秒 |
|---|---:|---:|---:|
| empty | 0→2 | 6→14 | 0.006→0.004 |
| 1 次，0 距離速度 | 3→3 | 910→28 | 0.009→0.005 |
| 200 次、所查日沒有紀錄 | 400→12 | 134390→165 | 0.704→0.025 |
| 200 次 | 420→12 | 1335758→172 | 4.950→0.051 |
| 1000 次、日期有間隔 | 2020→52 | 6196712→773 | 26.260→0.157 |
| 5200 次、上限5000 | **10220→262** | **30526042→3923** | **115.518→1.025** |

5,200 筆例：回傳結果列數約減少 97.44%，序列 JSON 結果大小減少約 99.987%，本次 warm p50 query/fetch 約降低 112.7 倍；七次配對 warm sample 交錯順序測量，並未計入 JSON 序列化時間。候選 `COUNT` 透過 covering index，不須舊版排序 temporary B-tree；`DISTINCT` 使用 date index；當日 aggregate 仍用索引查對應行。因此不能把結果列數等同掃描列數或成本下降率。空資料上新增兩列微小聚合結果，明列不吞掉配對反例。真 MySQL/Drizzle、實際 DB bytes/CPU/延遲、動作完整回歸、併發、實際雲端帳單均未驗。

## Spec Kit 建議與後續條件
PRD intent → 每個查詢指定必要欄位／最小副作用 → 獨立驗收。候選要求：(1) 只需統計的請求不得讀取 rawPathJson/snappedPathJson；(2) 對同一交易讀取快照原本成果等價，持續保護 userId、日期、empty、速度防負值／overflow、count cap；(3) 直接測實際 MySQL 及 tRPC 入口，TypeScript/Vitest 和 privacy masks 回歸，不改公開共享行為；(4) 選定固定 workload 的讀取列、回傳 bytes、p50/p95、記憶體、失敗率、真正每日計費或 API 呼叫成本，以實測證明不退化；(5) 負面對照其他使用者、並發完成、retry、XP receipt、不重複發放；(6) 在合法治理 owner 同意 scope 並認領後，分成最小更改三個動作與獨立整合回歸，先紅後綠，commit/push/遠端 readback，必要時快速 rollback。不能藉用量優化刪除必要交易或隱私保護。
 
SELECT：選取實際消費欄位，區分主畫面與聚合的責任，連結 PRD 和資料權限，推演空/一筆/跨人/上限等反例，選擇最小取數，依同考卷更新；不是固定 SOP。商業價值是使用者歷史越多越不容易把每次收錄變成讀回大量敏感資料，也更適於低成本 SaaS。仍需實際生產資料最小權限的聚合遙測來估成本，不要求所有專案盲達 10 倍。
 
實驗 probe.py blob `4d56bfac4e55b2048bb06963ecb87afd16e0a924` SHA256 `13ff25f8393256277a3ac1f3ed48016d5acb4859699f941fa2e973d6554d71f6`；observations.json SHA256 `d9ac6e7043a521c770218f428f163bbed536b28bea674ccd56e303f398ad021f`。工作包不含原 repo 程式，只提供 probe/結果與四個原始碼 pin；重播前從固定 head 取得文件，對照 probe SHA。
