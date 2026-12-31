# PulseTrail｜日期分布不同，成本成效不能用同一個倍率

2026-12-31，獨立補充考卷。固定候選分支 `7fdfc0a48335d800345c6fc3ddb72df28989026b`，原產品 code head 904228c1fe3056c120009fb1f5d156678d615474，main `2913077ac21af087252dffb072cc1e92fcffb37f` 未動。原生 MySQL 仍等待有權的隔離 server；此次只用實際生成 SQL 在 SQLite3.55.0 做額外合成分布查證，不再重寫 SQL、不變更產品或 index。

## 對照
原來 5,200 筆合成行程通常每 20 筆同一天（260 個日期）。若每一天只有一次行程，DISTINCT 日期就沒什麼省。若同一天有5,200筆，SUM/MAX 雖只回傳一列，仍須處理當日所有 relevant rows。對真正 MySQL 資源的影響需要 EXPLAIN/actual rows scanned/loops、DB driver/bytes 和實際 workload，不能等同下面的 results JSON size。

用原 native synthetic probe 的 exact helper/source SHA 驗證、實際當前 Drizzle 生成 SQL JSON SHA256 08533a38162bc8e94d237d80d207a1b2f1a3b82e66dc19ef1dd0c49d76a8534d，固定一個用戶5,200筆（100個完全合成座標點），另一個用戶1筆同日期且不同距離。三種日期分布、兩個 actor 共6組，實際比較原/新日期 set、streak、cap count、day distance/speed 全部一致。
 
| 日期分布 | heavy actor distinct dates | 舊/新 SQL returned rows（三查詢合計） | 舊/新結果 JSON bytes |
|---|---:|---:|---:|
| 20次/日 | 260 | 10,220→262 | 30,526,042→3,923 |
| 1次/日 | 5,200 | 10,201→5,202 | 30,413,013→78,016 |
| 5,200次同日 | 1 | 15,400→3 | 61,943,629→40 |
| tiny actor，旁邊 heavy actor 存在（各 shape） | 1 | 3→3 | 8,144→36 |

稀疏 case 合計仍減約49%返回列而非原密集97.4%；tiny 的 rows 完全沒有減少但避免讀取 path。這就是不強迫所有案例都達到10倍的理由。這些是**回傳給應用的列數及序列化資料大小**，不是 DB 掃描、billing 或正式使用者資料。沒有此輪 latency 數據。

## 真實 MySQL handoff 補充
保留兩個既有 native tests 不改。待實際 permitted fresh disposable MySQL server（UUID/socket/private data/skip networking guard）可用，先跑原 native 5,200 項正例、實際 tRPC/refetch/replay/隔離與 safe cleanup。如需效能決策再用以上兩種 extreme shape 和 tiny beside heavy，對同參數行數、查詢計畫、實際回傳 bytes、latency、必要 Gate 及成本衡量；如使用 EXPLAIN ANALYZE，它會執行查詢，僅可在此隔離 synthetic server 執行。現有 journeys_user_date_idx 在 schema 和原 migration 均存在，沒有證據需加新 index。原 native socket EPERM 已確認，這次不重試或繞過。此文件不代表真 MySQL 或 production Gate 通過。
 
Reproduce same isolated command `python sparse-replay.py` in evidence folder alongside baseline probe.py/generated-sql.json; probe source SHA pins and generated-sql hash checked. New probe blob a1db741e95c673e199021148fd298b2809fefcf8 SHA256 3c83c2ad3e81242e79dd7f450cae8471102425d537348b5943e78a44cfda2c6f; observations SHA256 f6bbb80f0d9da38adb3d9dc94a2cbccb1cfac1f9e1d252e725d0c939308045f5. No live data or DB writes.
