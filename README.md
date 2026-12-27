# OpenPorn

**[繁體中文](README.md) | [English](README.en.md)**

每個場景，每個動作，一 click 直達確切時刻。

線上版本：https://openporn.dawnstudio.app/

狀態：MVP v0 已上線 — Tag Channel 片段輪播、場景時間軸、瀏覽器內標籤工具（本機 segment + JSON 匯出）、18+ 年齡驗證、boss key。純靜態 app（index.html + app.js + styles.css + catalog.json），採用 hls.js 播放器，PLAYER_MODE 為 'direct'（proxy 屬 phase 2）。seed catalog 內的示範 segment 均標示為 DEMO / unverified。僅限 18+ 成年人。

OpenPorn 在場景層面為成人影片加上標籤，並為每個動作及場景附上時間戳，讓使用者直達確切時刻，並可隨時重溫。旗艦功能：Tag Channel / Clip Rotate — 選定一個標籤，來自多部影片及多位演員的相符片段便會自動輪播。OpenPorn 只是索引及標籤層（首個測試中的來源：missav.ai）；本身不託管亦不串流任何內容。

來源：Dawn 紀錄中的創始 brief（2026-11-29）。
