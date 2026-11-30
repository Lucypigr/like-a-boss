# K線大亨 Like a Boss 📈

用**真實市場**的 K 線學技術分析，跟 AI 交易者比賽誰賺得多的網頁遊戲。純前端、可直接部署在 GitHub Pages。

## 玩法

1. **選戰場**：加密貨幣 / 美股 / 台股，挑一檔標的（或隨機），選日 K 或 4 小時 K、回合數、要不要盲測、能不能放空。
2. **選對手**：從 9 位 AI 交易者中挑 1～5 位，每位只用一種技術分析方法。
3. **對戰**：遊戲從歷史中隨機挑一段行情，一根一根揭曉 K 線。你看指標判斷要 **買進 / 賣出(放空) / 平倉**，再按 **下一根 ▶**。
4. **結算**：資產最多的人獲勝。結算畫面有資產曲線、成績單、教練講評和完整復盤。

快捷鍵：`B` 買進、`S` 賣出、`C` 平倉、`空白鍵` 下一根、`A` 自動播放。

## 特色

- **真實行情，共 325 檔**：
  - 加密貨幣 101 檔，**以幣安（Binance）官方行情 API 為主**（96 檔）；幣安沒上架的 OKB、CRO 取自 OKX，XMR、KAS、TON 取自 Kraken。日 K 與 4 小時 K 各約 2000 根，開局時瀏覽器還會再向幣安即時補上最新 K 線。
  - 台股 170 檔（上市 145、上櫃 24、加權指數）、美股 54 檔，取自 Yahoo Finance，約 10 年日 K。
  - 選單可依分類篩選或搜尋。
- **指標跟看盤軟體一模一樣**：可在「⚙️ 參數」選擇
  | 預設 | MA | BOLL | MACD | RSI | KD |
  |---|---|---|---|---|---|
  | 幣安 App（加密貨幣預設） | 7 / 25 / 99 | 20, 2 | 12, 26, 9 | 6 / 12 / 24 | KDJ 9, 3, 3 |
  | 台股券商（台股預設） | 5 / 10 / 20 / 60 | 20, 2 | 12, 26, 9 | 5 / 10 | KD 9, 3, 3 |
  | TradingView（美股預設） | 20 / 50 / 200 | 20, 2 | 12, 26, 9 | 14 | Stoch 14, 1, 3 |
  | 自訂 | 任意 | 任意 | 任意 | 任意 | 任意（台式 KD 或 TV Stoch 算法） |

  公式與 TradingView / 券商軟體相同（RSI 用 Wilder 平滑、MACD 用 EMA、BOLL 用母體標準差、台式 KD 起始 50 遞迴平滑），並已用獨立實作逐根比對驗證。開局前會先跑 300 根以上的歷史 K 線，讓圖上每一根的指標都已收斂，數值與看盤軟體一致。
  小時線以玩家所在時區顯示（與幣安 App 相同），台股成交量以「張」顯示。
- **技術小幫手**：用白話即時解讀指標狀態（黃金交叉、超買超賣、爆量、通道壓縮……）。
- **AI 對手**：均線阿伯、RSI 小姐、MACD 博士、布林忍者、海龜大師、KD 阿姨、量化機器人 Q、存股阿嬤、射飛鏢猴子。點排行榜上的 AI 就能在圖上看到它的買賣點。
- **指標教室**：每個指標的原理、用法和示意圖。
- **成長系統**：經驗值、等級稱號、14 個成就、每日挑戰、戰績紀錄（存在瀏覽器 localStorage）。
- 預設台灣習慣的**紅漲綠跌**，可在設定改成綠漲紅跌。

## 部署到 GitHub Pages

1. 把程式碼合併到 `main` 分支。
2. 到 repo 的 **Settings → Pages → Build and deployment → Source** 選 **GitHub Actions**。
3. 推送到 `main` 後，`.github/workflows/deploy.yml` 會自動部署；之後每天會自動抓最新行情並重新部署（新資料只放進網站，不會 commit 回 repo，避免 repo 越來越大；repo 內的 `data/` 是抓取失敗時的備用快照）（也可以在 Actions 頁面手動執行）。

## 本機執行

```bash
node scripts/fetch-data.mjs     # 更新 data/ 內的行情（需 Node 18+）
python3 -m http.server 8000     # 然後開 http://localhost:8000
```

> 要用 http 伺服器開，直接雙擊 `index.html` 會因瀏覽器安全限制讀不到資料。

## 專案結構

```
index.html                 遊戲頁面
css/style.css              介面樣式
js/main.js                 遊戲流程、畫面、結算、成就
js/chart.js                K 線圖（TradingView Lightweight Charts）
js/indicators.js           技術指標計算與白話解讀
js/traders.js              帳戶、手續費與 AI 交易策略
js/lessons.js              指標教室內容
js/data.js                 載入資料與加密貨幣即時更新
scripts/fetch-data.mjs     抓取行情的腳本（GitHub Actions 每日執行）
data/                      行情資料快照
vendor/                    Lightweight Charts v5.0.9（Apache-2.0）
```

新增標的：在 `scripts/fetch-data.mjs` 對應的清單（`BINANCE`、`OKX`、`COINBASE`、`KRAKEN`、`US`、`TW`）加一行，再執行一次腳本即可。台股只要填代號，腳本會自動判斷上市或上櫃。

---

本遊戲僅供學習技術分析，不構成任何投資建議。圖表由 [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/) 提供。
