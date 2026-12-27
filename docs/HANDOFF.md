# BM27（The Baseball Manager 2027，原名 DUGOUT）開發交接

- 遊戲顯示名稱為 BM27／The Baseball Manager 2027；網址、儲存庫名稱與存檔鍵仍為 dugout，不可改名，否則舊存檔讀不到。
- 新世界由 `engine.js` 的 `START_YEAR`（2027）開季；沒有 year 的舊存檔在 migrateSeason 視為 2026，已存在的世界存檔維持原本年份。

目前來源為 Sites v0.6，提交 eea75977a7280239c45d18cc8512b7839a6539ca。GitHub 專案現為後續主要來源，試玩網站為 https://hyyang0509.github.io/dugout-baseball/ 。未複製 Sites 身分設定、權杖或裝置存檔。

原生 HTML/CSS/JavaScript modules，無建置相依套件；Python 僅供資料整理。先維持玩法與存檔相容，不必先整套重寫框架。

## 存檔與引擎

- 世界存檔鍵：dugout.world.v1（v3.3 起在 IndexedDB，見 v3.3）；dugout.save.v1 等是 v0.7 以前的單一聯盟存檔，不再使用。engine VERSION=5。v4.1 起世界存檔頂層有 records（紀錄室，見 v4.1）。v4.0 起世界模式換季時的董事會補助改由 offseason.js fundClubs 計算（豪華稅）。
- year/career/playerPool/offseason 保存年度演化；讀取時先 seasonData(base,save)，再 migrateSeason。
- advanceSeason 克隆舊存檔後演化。重新開局必須使用獨立的 baseData 初始名單。
- 世界存檔用 world.packWorld 寫入：playerPool 中與原始快照相同的靜態欄位（STATIC_KEYS：來源網址、原文姓名、資料來源、投打、背號等）不寫入，restoreWorld 一開始以 unpackPools 依球員 id 從目前 bases 補回。新增會在比賽中改變的欄位時，不可放進 STATIC_KEYS。非使用者聯盟 trimAI 時清掉 s.offseason（年度變化清單只給使用者聯盟看）。
- 先發投手：chooseStarter 先在輪值中找體力 ≥ 70、最久沒先發（condition.lastStart）的人；都不行才退回依體力與能力挑選。
- 球員姓名連結：app.js 的 MutationObserver 在 #app 與 #modal-root 變動後呼叫 linkifyNames，把一般文字中的現役球員姓名換成 .player-link 按鈕（data-action="player"，含 data-league）。按鈕、select、svg、.profile-header 與 [data-nolink] 內不處理；要排除某區塊就加 data-nolink。player 動作會記住原本的視窗（modal.back），關閉後回去。
- 事件：EVENT_RATE=.25；drawStory 以 s.storyLast（{id:{y,d}}）做冷卻（STORY_COOLDOWN，模板可用 cooldown 覆寫），模板的 leagues 限定聯盟、scene 指定插圖（art.js 讀 STORY_BY_ID）。新模板只能用 cast 鍵 p（打者或任何人）與 q（投手），測試會以真實球員逐一建構並執行每個選項。
- 導覽（v4.2.1）：頁面清單在 app.js navList()；手機底部導覽由 mobileNav() 切成前 4 頁常駐、其餘放進「更多」（modal type 'more-nav'），新增頁面時不必另外改手機導覽。比分、賽果的隊名用 short(id)（SHORT_NAME 對照日職、中職；其他聯盟用 abbr）。
- 配色（v4.2.2）：淺色是預設樣式，深色用 [data-theme=dark] 覆蓋。styles.css 末段有一組 `:where(html:not([data-theme=dark]))` 覆蓋，把米色底上的文字調到 4.5:1 以上；新增淺色模式的文字顏色時也要達到這個對比。隊徽字母顏色由 app.js badgeInk() 依隊色決定（--badge-ink）。
- 球員庫（page 'players'）：pdbRows 由各聯盟 rosterFor 組出，搜尋只重繪 #pdb-results 以保留輸入焦點；其他聯盟能力用 ovrView，不洩漏未偵查的真實數值。
- 虛構新人姓名依聯盟（engine.js ROOKIE_NAMES），並避開同聯盟現有球員姓名。
- 電腦球隊每場開賽前自動重排九人打線；玩家球隊預設自動，手動調整後（`state.manualLineup`）改用玩家打線，僅替補傷兵與疲勞球員。守位必須完整且不重複。
- 引擎使用種子 RNG，不改為 Math.random。
- 財務均為遊戲美元，現金與收支帳必須對帳。
- 換季/重新開局儲存失敗時回復原狀態。

## 下一步

1. 舊網址存檔移轉，保留原進度並驗證內容。
2. 帳號、雲端存檔、版本衝突保護與備份。玩家存檔不可提交 GitHub。
3. 多聯盟統一球員 ID、資料格式與賽制。能力已是同一尺度（toWorldScale）；跨聯盟比賽見 v4.3。
0. 選秀與新秀培育已上線（v4.2，見本文件「v4.2」）。可能的後續：日職第一輪重複指名抽籤、拒簽、旅外選秀（規格列為之後的選項）。
4. 跨聯盟重複球員：韓職 2026 名單的 崔斯坦（Tristan Beck）、華森（Troy Watson）、福谷浩司，仍在較舊的美職、日職快照裡（README「韓職資料」）。已登記在 data_pipeline/cross_league_reviewed.json 的 duplicates。下次更新美職／日職名單時一併處理；直接從名單刪除會讓已有 playerPool 的存檔補不回 STATIC_KEYS（投打等），舊名單也要依 LEGACY_ROSTERS 保留。

四聯盟（美職、日職、韓職、中職）都已在同一個世界運作；跨聯盟比賽只有 v4.3 的開季前交流賽與亞洲職棒大賽（見「v4.3」），不計入任何聯盟成績。日職、中職能力已依成績換算（v2.x，enrich_asia_ratings.py），詳見 README。

初始名單為 2026/10/30 MLB 快照，非即時。新人均為虛構。v1.6 起投手統計含自責分（ERA）、勝敗、救援、中繼與救援失敗；舊存檔的既有失分視為自責分，勝敗等從升級當天（state.decisionStatsFrom）起計。投打統計含季後賽，團隊勝負只計例行賽。

## v0.7 三聯盟

- dist/leagues.js 定義三聯盟與分開存檔；MLB 保持 dugout.save.v1，另有 dugout.save.cpbl.v1 / dugout.save.npb.v1；dugout.league 記最後選擇。
- switchLeague 先成功取得資料再切換，先 hydrate 再 migrate；讀取失敗不覆寫原存檔。
- 30 隊賽程算法保留；6/12 隊用循環賽與 Euler 定向產生 81 場，主客各 40/41 場。
- fetch_asia_rosters.py 可重建官方名單，遇缺隊、重複 ID、不完整守位會失敗；npb_names_zh.json 保存中文音譯對照。
- 47 項測試包括兩新聯盟的完整球季、換季、存檔 hydrate、交易、姓名與賽程。

## v1.6 數據與守位

- engine.js：positionProfile/positionsOf 回傳主守位＋可兼守位＋DH；日職 IF/OF 依球員 ID 與守備＋速度決定主守位，換季時寫回 p.position 固定。defenseAt 依守位打折；assignFielding 湊不齊九個守位時才允許緊急守位（捕手除外），無偏好時以兩兩交換提高總守備。
- ovr/potential：畫面上的總評（含主守位守備）與潛力；交易與財務仍用 overall。
- simulateGame 記錄自責分、二三壘安打、被全壘打、先發、勝敗、救援、中繼、救援失敗、優質先發（recordDecisions）；game.decisions 記本場勝敗救援。
- dist/stats.js：batLine/pitchLine、OPS+/ERA+、可排序表格欄位與 statRows。

## v1.7 GM 第二階段

- dist/gm.js：teamProfile（能力計算的戰力剖面，可帶 moves 做假設交易）、leagueProfiles（依日/交易/傷兵快取的聯盟排名）、teamReport、tradeImpact、首席助理（assistantOf/assistantVerdict/assistantReport/suggestTarget/hireAssistant）。助理存於 s.assistant，advanceSeason 帶入下一季。
- engine.js 交易：offer 改為 {targetTeam, give[], get[], cash}，cash 正數為提案方付、負數為對方付；normOffer 相容舊的 giveId/getId。packageValue 依 1／0.55／0.3 遞減。現金價值依 moneyScale 換算。tradeLog 同時保存 give/get 陣列與 giveId/getId。

## v1.8 GM 模式

- dist/front.js：總教練（s.manager，套用 starterLimit/lineupBias 到使用者球隊）、董事會（s.board，依季重建目標，信任度同隊沿用）、GM 紀錄與稱號（s.gm）、鄉民輿情（s.fans）。透過 engine.HOOKS（globalThis 共用）接上每日結算、交易前與釋出；AI 聯盟（aiOnly）不跑。advanceSeason 會帶上 gm/board/fans/manager。
- engine.js：releaseCheck/releasePlayer（ownership 設為 'FA'，休賽季加入自由球員市場）、isImport/importCount/FOREIGN_LIMIT（交易檢查洋將上限）、autoLineup 可帶 bias、settleDay 記錄主場場次與觀眾並依輿情調整使用者主場觀眾。
- 場外事件（offfield）改為四種輕微情節，使用 clubhouse 選項機制；舊存檔中尚未處理的虛構人物事件仍可照舊處理。
- 被解職：season 結束時 board.result.fired；app 顯示 firedSection，takeJob 會改 w.teamId 與 s.teamId。

## v1.9 合約

- s.salaries：鎖定年薪（salaryFor(s,p)，缺值時退回 salaryOf 行情）；world.ensureContracts 補齊，completeOffseason 依續約、簽約、補人重建並交給下一季。s.pendingSalary：季中提前續約的新年薪，休賽季生效。
- contractAsk/offerOutlook：開價與底線（每季固定）；setExpiringOffer 設定續約開價，completeOffseason 低於底線者進市場並發新聞。o.userControlled 列出自動續約的年輕球員與新年薪。
- 休賽季：startOffseason 設 user.offseasonTrades=true，evaluateTrade/releaseCheck 據此開放；releaseInOffseason 付清剩餘合約並加入 o.freeAgents。
- 季中自由球員：freeAgentPool（s.faPool，每週）、signCheck、signFreeAgent（寫入 s.playerPool，呼叫端需重建 data）。

## v2.0 韓職與 1–100 顯示

- dist/data/roster_kbo.json：v2.1 起由 data_pipeline/update_kbo_wiki.py 產生（韓文維基百科各隊名單模板＋新球員條目的 infobox；以 roster_kbo_20251031.json 為能力來源）。2025 版由 build_kbo.py 從 KBOFM2025 CSV 產生，保留為 roster_kbo_20251031.json。KBO 官網 robots.txt 禁止未經核准的自動收集，不可抓取。姓名轉寫在 data_pipeline/kbo_names_zh.py。
- 名單快照更新與舊存檔：leagues.js 的 LEGACY_ROSTERS 以 generated_at 對應舊快照檔；app 讀檔時 world.legacyRosterNeeds 找出還沒有 playerPool、dataVersion 不同的聯盟，attachLegacyPool 把舊名單（toWorldScale 後）寫進 playerPool，再 restoreWorld。之後更新任何聯盟名單，都要把舊檔保留並登記在 LEGACY_ROSTERS。
- LEAGUE_ORDER 加入 KBO；origin 'KOR'；FOREIGN_LIMIT/FOREIGN_QUOTA KBO 4；LEAGUE_PAY .15；LEAGUE_SCALE 縮小差距（NPB -6、KBO -9、CPBL -12）。restoreWorld 對缺少的聯盟呼叫 addLeague，模擬到使用者聯盟同一天。
- g100(v) 只用於顯示：70 + (v − 50) × 1.6，限制在 1–100；g100delta 用於戰力差。引擎與存檔數值仍是 20–80。
- offseason.market.crossTotal 記錄跨聯盟移動總數。

## v2.8 打席模型

- engine.js 的 plateOdds(s,batter,pitcher,defense) 回傳每個打席的三振、保送、全壘打、安打機率（皆為佔全部打席的比例），以及安打中的二壘、三壘安打比例。simulateGame 只透過它擲骰。
- 安打 = 場內球比例 ×（場內球安打率）。場內球安打率由接觸、力量、速度、位移、球威、控球與 teamDefense 決定，所以三振、守備都會影響失分。
- 跑壘與雙殺依跑者／打者速度調整；用球數在擲出結果後決定。
- tests/ratings-impact.test.js 檢查各能力的影響方向，並跑一個美職球季確認能力與 OPS、防禦率、勝率的相關係數，以及每隊每場 3.8–5.2 分。調整係數後要一併跑這個測試。

## v2.9 WAR

- stats.js：warContext(s)（聯盟 wOBA、WOBA_SCALE、每九局失分、每勝得分 rpw）、batWar(b,ctx,p)（bat/pos/fld/rep 皆為得分，war 為勝場）、pitWar(q,ctx)、playerWar(s,p,ctx)、fmtWar。stats.js 自 engine.js?v=30 匯入 defenseAt、primaryPosition；更新資產版本號時要一起改。
- statRows 多一個 playerOf(id) 參數，打者 WAR 的守位與守備需要球員資料；沒有傳入時守備為 0、未記錄守位的場次算 DH。
- simulateGame 在 s.batting[id].pos 記錄每個守位的出賽場次（依 s.teams[t].fielding）。沒有 pos 或場次不足的部分以主守位計。
- 投手 WAR 用全部失分（RA9），因為本遊戲投手會影響場內球安打率，不適合只用 FIP。守備得分沒有從投手扣除，係數刻意偏小。
- tests/war.test.js 檢查各部分的方向、全聯盟總量與打者比例、守位紀錄，以及球隊 WAR 與得失分差的相關。

## v3.0 寫實照片

- dist/img/ 有 10 張 AI 生成照片（stadium-night、dugout、champion、offseason、office；v4.3.3 加 playoffs、draft、international、trophy-room、clubhouse），1600×884 WebP，每張小於 200KB。由擁有者用 Gemini 生成；照片不可出現清楚人臉、真實隊徽、可辨識的真實球場或文字。
- app.js：photoBanner(name,alt) 產生辦公室、休賽季的橫幅（figcaption 標示 AI 生成示意圖）；開始畫面 .welcome-intro 與首頁 .season-hero 以 .photo-bg + .photo-stadium/.photo-dugout/.photo-champion 當背景，內含 .photo-note 標示。賽季結束時首頁改用 photo-champion，季後賽期間（phase==='playoffs'）改用 photo-playoffs。v4.3.3 起 photoBanner(name,alt,pos) 可帶 object-position，橫幅也用在選秀分頁（draft）、紀錄室國際賽（international）、GM 生涯（trophy-room）與名單與打線（clubhouse）。查資料的頁面（球員庫、戰績、新聞）刻意不放照片。
- CSS 背景規則用 `:root .photo-bg.photo-x` 提高優先順序，才能蓋過主題的 `html[data-theme=dark] .season-hero{background:…}`。
- 事件視窗不再有插圖；art.js 只剩 defenseDiagram／shortName。stories.js 模板的 scene 欄位已無作用，保留以免動到 139 個模板。
- tests/art.test.js 檢查照片存在、小於 200KB、有被使用，且每個照片位置都有 AI 生成標示。

## v3.1 最佳陣容與自動續約釋出

- gm.js：bestLineup(s,data,teamId) 以 leagueProfiles 的最佳九人與守位，加上前五名先發（依 ovr）與頭號後援（依 pitchValue），回傳 DEPTH_SPOTS 每格的 value（打者用 spotValue：打擊＋該守位守備，權重同 ovr 的 OVR_DEF_WEIGHT）、聯盟同格排名、tone（前三分之一 strong、後三分之一 weak）與 upgrades。沿用 cached 的快取鍵。
- art.js defenseDiagram 的 entries 可帶 tag（第二行文字）與 tone（weak 紅框、strong 粗金框）；不帶時外觀不變。
- 休賽季釋出：offseason.js 的 offseasonReleaseCheck／releaseInOffseason 對 o.userControlled 的球員傳 {controlled:true} 給 releaseCheck，略過「合約今年到期」的限制，並把他從 userControlled 與 resigned 移除，避免 completeOffseason 又替他續約。app 的釋出視窗在休賽季改用 offseasonReleaseCheck。

## v3.2 季後賽與球員庫

- dist/postseason.js（無 import 的純函式）：formatFor(league, teamIds) 決定 mlb／npb／kbo／cpbl／top4；MLB_DIVISION 與 NPB_LEAGUE 是分區對照（資料檔沒有分區欄位，新增球隊要一起更新，否則該聯盟退回 top4）。playoffPicture 算目前晉級名單與說明；startPlayoffs／advancePlayoffs 建立與推進對戰；series 物件 {key,label,teams:[上位,下位],wins,adv,need,pattern,played}，pattern 每個字元是一場（H＝上位主場）。migratePlayoffs 把舊的 {round:'semifinal'|'final'} 轉成 top4 格式。
- engine.js：nextDay 例行賽結束呼叫 startPlayoffs；季後賽每天每組未結束系列賽各打一場，advancePlayoffs 後若有 champion 就結束球季。currentPicture(s) 給畫面與董事會目標用。中職 s.halves.first／second 由 recordHalves 每天記錄，halfBoundary(s) 為 ceil(81/2)=41。
- 美職季後賽最多 22 天（舊制 8 天），整季約 94–103 天。
- app.js：teamTables 依 standingGroups 分表；playoffPanel 顯示目前與歷史輪次；userOnBye 處理第 1、2 種子輪空時的首頁文字。
- 球員庫：pdbRows 每列加上 war、plus（OPS+／ERA+，打席 20、局數 10 以上才排序）、pot（只有自己聯盟）、salary、years、strategy、locked（untouchables）、tradable。pdbDeal 篩選只列自己聯盟。pdb-trade 動作把 tradeDraft 設為 {targetTeam, get:[id]} 並切到辦公室交易頁。

## v3.3 存檔改用 IndexedDB

- dist/storage.js：createSaveStore({key,idb,local})。load() 回傳 {text,where:'idb'|'local',savedAt,size,raw,format,migrated} 或 null；save(text) 合併寫入（寫入中再呼叫只會在結束後寫最新一份），回傳 {ok,where,size,...}。idb／local 後端可注入，tests/storage-v33.test.js 用記憶體假後端。
- IndexedDB 紀錄：{v:1,format:'gzip'|'json',data,savedAt,raw,size}。沒有 CompressionStream 時存未壓縮 JSON。
- 搬移：localStorage 有存檔時寫入 IndexedDB、讀回比對字串完全相同後才刪 localStorage；失敗就繼續用 localStorage。兩邊都有時比較 savedAt（app 的 saveText() 每次存檔寫入 world.savedAt；舊存檔沒有 savedAt 視為最舊）。
- 解不開的 IndexedDB 紀錄丟 SaveReadError，並另存一份到 `dugout.world.v1.unreadable`（已有就不覆蓋）；IndexedDB 存在卻無法開啟、localStorage 也沒有存檔時同樣報錯。app 在選隊畫面顯示 .load-problem。
- app.js：save() 同步產生 JSON、排入非同步寫入，結果由 saveDone 更新 saveError／saveInfo；需要失敗回復的地方（installSeason、進入休賽季）用 await saveNow()。installSeason 改為 async，回傳 Promise<boolean>。有未完成寫入時 beforeunload 會提示。
- openSave(parsed)：舊名單補 playerPool 後 restoreWorld；讀檔與匯入共用。匯出檔就是 packWorld 的 JSON。
- 存檔大小（中職、seed 7）：新開季 401KB → gzip 53KB；季末約 2.6MB 字元（localStorage 以 UTF-16 計約 5.2MB，即原本無法儲存的原因）→ gzip 約 340KB；休賽季後約 1.4MB → 185KB。v3.0 的照片只在 dist/img/，不進存檔。

## v3.4 董事會難度

- front.js：DIFFICULTY（easy／normal／hard／hell：start、fire、penalty、checks、midFire）、DIFFICULTY_ORDER。難度存在 s.gm.difficulty（advanceSeason 帶 gm 到下一季）；沒有這個欄位的舊存檔由 gmOf 補成 easy，等於 v3.3 以前的規則。
- s.gm.season.low：本季玩過的最低難度。setDifficulty(s,level,{initial}) 調低隨時可以；調高只在 canRaiseDifficulty（例行賽第 0 天，或球季結束且沒有待處理的解職）。第 0 天改難度時本季直接算新難度；生涯第一季第 0 天改難度時，信任度也改成新難度的起始值。reviewSeason／季中解職寫入 g.history 的 difficulty 是 season.low。
- 新遊戲：app 在 makeWorld 後呼叫 setDifficulty(userSeason(w),level,{initial:true})（刪掉 s.board，讓 boardOf 以 start 建立）。原隊重玩沿用目前難度。
- confidenceDelta：(考核−60)×.6＋輿情×.15＋稱號，乘上這次考核涵蓋的球季比例；負值再乘 penalty。季中考核（midSeasonReview，daily hook 在 midNoted 之後呼叫）依 checks（困難 [.5]、地獄 [.25,.5,.75]）各用掉一部分比例（b.applied），季末只用剩下的比例，一季總權重仍是 1。困難、地獄不再發「期中評估」新聞，改發季中考核新聞。
- 季中解職：b.result={fired:true,midseason:true,handled:false,day}。jobLost(s) 為真時 app 的 simulate 不推進、模擬按鈕停用，首頁顯示 firedSection。takeJob 在季中：新董事會 result=null、joinedDay=s.day，季末照常考核但不會解職，也不做季中考核。新工作起始信任度：easy 55（舊規則），其他為該難度 start−5。
- 目標（makeGoals）：DIFFICULTY 的 winsBonus（0/2/4/6）加到勝場目標；extra 加目標：'rank'（standings 名次 ≤ 預估戰力名次，地獄再 −1）、'money'（已有 profit 就加 attendance，否則加 profit），各權重 25 後整體正規化成 100。boardStatus 的給分：floor（0/.5/.6/.7）以下 0 分，以上線性到 1；easy floor 0 等於舊算法。目標在董事會建立時產生，季中調低難度只改給分、不改目標。
- 平衡參考（中職＋韓職各隊 × 2 種子、GM 不操作）：第一季被解職 輕鬆 0%、標準 9%、困難 28%、地獄 69%；兩季累計 0%、9%、41%、91%。只改目標或門檻都要重跑類似的模擬。

## v3.5 GM 生涯與名人堂

- dist/career.js（純函式）：生涯檔 {kind:'bm27-gm-career',version:1,gms:[{id,name,createdAt,seasons:[]}],lastGmId,savedAt}，存在 IndexedDB 鍵 dugout.gm.v1（CAREER_KEY），與世界存檔分開，用同一個 createSaveStore。
- 只保存每季紀錄（seasons）。聲望（reputationPath）、總計（careerTotals）、時間軸（stints）、成就（achievements）都從紀錄推算，所以同一季記兩次不會重複計算。紀錄鍵 seasonKey = worldId|year|teamId|m或s；seq 是第一次記入的順序，聲望依 seq 累計。
- 世界存檔：w.gm={id,name}、w.worldId（舊世界用 'w-'+createdAt）。app 的 save()／saveNow() 先 syncCareer()：把 userSeason 的 gmOf(s).history 全部 upsert 進生涯檔，有變動才寫入。
- front.js 的 g.history 每筆多了 careerFacts：league、w/l（季中接任扣掉接任前戰績：board.joinRecord）、playoffs、rounds（季後賽贏的系列賽數，用 seriesWinner）、budgetPct（預算在聯盟內的位置）、share（本季在任比例）、joined、titleIds；季中解職另有 day。舊紀錄沒有 league 時標 legacy，季後賽只看冠軍。
- 年薪：SALARY_RANGE（美職 1.0–4.0M、日職 0.4–1.5M、韓職 0.25–0.8M、中職 0.12–0.4M）依 budgetPct 內插，乘 share。獎金（年薪比例）：季後賽 10%＋每輪 5%、冠軍 25%、考核 80 以上 10%。只記在生涯檔，不動球團財務。
- 聲望：起始 20；每筆 (勝率−.5)×40×min(1,場數/60)、季後賽 3＋每輪 2、冠軍 10、(考核−60)×.1、頭銜（冠軍操盤手、金頭腦 +2；暴君、豪賭客 −2）；正值乘聯盟（美 1.15、日 1、韓 .9、中 .85）與難度（.8/1/1.25/1.5）；解職 −8；每筆整季紀錄後往 30 回歸 4%；0–100。等級：無名 <30、普通、知名 55、頂尖 75、傳奇 90。
- 匯出世界存檔時附 gmCareer（只含這位 GM）；匯入時先取出，再驗證世界，安裝成功後 mergeProfiles。生涯檔讀不開時 careerBlocked，不寫入、不匯入。
- 舊存檔（沒有 w.gm）讀檔後跳出 name-gm 視窗：建立或延續 GM，已完成的球季一起記入；略過則記為「無名 GM」。
- 介面：選隊畫面的 GM 名字／延續既有 GM（gmIdentity、chosenGm）；側欄「GM 名人堂」（page 'hall'，手機底部列不放，從董事會頁的 GM 生涯連過去）；選隊畫面右上角開 modal 'hall'。hallHTML 有 data-nolink，避免 GM 名字被當成球員連結。

## v3.6 世界與 GM 綁定、紀念圖、退休

- 一個世界就是一位 GM：w.gm={name,createdAt,retired?}。career.js 的 careerOf(w, gmOf(userSeason).history) 把歷史紀錄轉成 {name,createdAt,retired,seasons}，聲望、總計、時間軸、成就照舊推算。生涯不再另外儲存，save() 也不再同步。
- v3.5 的 dugout.gm.v1 不寫入、不刪除。app 的 loadLegacyCareers() 開啟時讀一次，把名字不同於目前 GM、且有球季的 GM 列在「GM 生涯」頁的「舊版保存的 GM」，可下載他們的紀念圖。匯入 v3.5 匯出的存檔時，忽略其中的 gmCareer 欄位。
- 新遊戲與「原隊重玩」都要輸入新的 GM 名字（restart-name 視窗，可先下載目前 GM 的紀念圖）；重新開始視窗也有「先下載生涯紀念圖」。
- dist/memento.js：mementoData(gm)（純資料，可測）與 drawMemento(ctx,d,{draw})。先用 draw:false 量高度，再設定 canvas 高度後繪製；寬 1080px，每季紀錄最多 18 列（較早的顯示「另有 N 季」）。app 的 mementoImage 轉 PNG（檔名 bm27-gm-career-日期.png；中文檔名在部分瀏覽器會被丟掉）。紀念圖視窗顯示預覽圖（手機可長按儲存）；支援 Web Share 檔案分享的裝置多一個「分享或儲存到相簿」按鈕，其他用下載。
- 退休：被解職時的選項多了「退休，結束生涯」。confirm-retire 寫入 w.gm.retired={year,day,teamId} 並 saveNow；render() 遇到 retired 改畫 renderRetired()（唯讀，只能看生涯、下載紀念圖、開新遊戲），simulate 也會擋下。
- 「GM 名人堂」改名為「GM 生涯」（page 'hall'），只顯示目前 GM；多 GM 排名、生涯檔匯出／匯入都已移除。

## 發佈（GitHub Pages）

- .github/workflows/pages.yml：test → build（configure-pages、upload-pages-artifact，上傳 dist/）→ deploy（deploy-pages，actions: read、pages: write、id-token: write）。PR 只跑 test。
- 2026-11-24：v3.6（#30）合併後，原本在同一個 job 裡「上傳後馬上發佈」的 deploy-pages 連續 5 次回報 Found 0 artifact(s)（上傳明明成功）。在同一次 run 重跑失敗的 job 會變成兩份 github-pages artifact，也會失敗。#31 依官方範本拆成 build/deploy 兩個 job 並給 actions: read 後成功（run #71）。無法確定是哪一項修正生效，還是 GitHub 那段時間剛好恢復；拆開本來就是官方做法，維持這樣。
- 合併不等於發佈：合併後要確認 main 上「Test and deploy DUGOUT」的 deploy job 成功，才算上線。要重新發佈就手動觸發新的 run（workflow_dispatch），不要對 Pages run 用「Re-run failed jobs」。

## v3.7 GM 合約、挖角、跨聯盟、等待機會

- dist/jobs.js。合約存在 gmOf(userSeason).contract={teamId,league,from,years,salary}；ensureContract 在 render 時補上（舊存檔：本季起 3 年）。yearsLeft(c,year)=from+years−year（含當年）。年薪 clubSalary＝career.js 的 salaryForBudget（聯盟範圍內依球團預算）。
- marketReason(w)：fired（季末解職）／midseason（季中解職，只限同聯盟）／expired（季末合約到期）／poach（季末，合約未滿）／waiting（等待一季後）／null（有 w.offseason、已簽下季合約 from>year、退休）。ensureMarket 依 key（年|原因|球隊）只算一次，存在 s.gmMarket（choice 為已接受的 index）。offers 由 idHash(worldId, 年|原因|球隊|聯盟) 種子產生，重新整理不會變。
- 聲望門檻（eligible）：同聯盟弱隊一定可以、中段 40、強隊 55；較弱聯盟 45（弱）／55；高一級聯盟 75／85／90；高兩級以上 85／92（LEAGUE_LEVEL：中職 0、韓職 1、日職 2、美職 3）。數量：到期 2–3、挖角（聲望 55 以下 0）、解職與等待 1–2（聲望很低時一半機率沒有）。到期且信任度 ≥ 解職門檻＋10 時，原球團加一份續約（年薪＋5%）。
- 挖角（約內）只能接受 stepUp（較高層級聯盟，或同聯盟預算較大的球團），blocked 的按鈕停用。新東家付補償金＝剩餘年薪（本季之後）×50%，從新球團現金扣、加到原球團；本季歷史紀錄標 leftEarly（聲望 −4，時間軸記「跳槽」）。
- 解職：front.js 在 history 紀錄 contractSalary 與 owed（本季之後的年薪），career.js 的 payFor 把 owed 當解約金（severance）算進收入，合約清除。
- acceptOffer：同聯盟用 takeJob（{check:false}）；跨聯盟只在季末，先 finishWorld，再把 gm／gmMarket 移到新聯盟的 season，舊 season 設 aiOnly、teamId=null、trimAI，w.userLeague／w.teamId 換成新的，再 takeJob。新合約 from＝季末為下一年，季中為今年。
- 等待：startWaiting（w.gm.unemployed，使用者聯盟 aiOnly，沒有事件與考核）。app 的 waitSeason：季中就把剩下的球季打完並設 w.gm.waited；季末則 startIdleSeason（休賽季用預設選擇）後打完一整季，recordIdleSeason 在 history 加 {unemployed:true}（聲望 +2，不算執掌球季）。之後 marketReason 為 waiting。render 遇到 unemployed 改畫 renderUnemployed。
- 進入休賽季前，合約到期必須先做決定（marketDecided）；季末的挖角可以不理。
- 聲望 v3.7 調整：(勝率−.5)×30、季後賽 2＋每輪 1、冠軍 5、(考核−60)×.05、每季往 30 回歸 6%（v3.5 約 8 季就到 100，太快）。穩定打進季後賽的標準難度 GM 約第 7 季到 55，常拿冠軍約 6 季到 75。

## v3.8 季後賽席次說明、打完球季、自訂非賣品

- app.js rankNote()：首頁排名卡說明依 postseasonFormat（PLAYOFF_SPOTS）與 currentPicture，不再寫死前四名。
- postseason.js teamAlive(po,id)：有種子、沒輸掉任何系列賽、尚無冠軍。engine.js userSeasonOver(s)：finished，或季後賽且 !teamAlive。nextDay 在 userSeasonOver 時不產生使用者球隊的事件、手感變化（AI 新聞照舊）。app 在季後賽且 userSeasonOver 時顯示「直接模擬到季末」（simulate(999)，遇事件、結束或解職照樣停）。
- AI 非賣品（untouchables）：依球隊策略，爭冠 2 人、觀望 1 人（全隊交易價值最高）；重建 2 人（25 歲以下價值最高）。每天依戰績重算。
- 使用者非賣品：s.userUntouchables（最多 USER_LOCK_MAX=3），userLocks 只回傳仍在本隊的人，setUserLock 檢查。findTradeProposal（AI 向使用者提案）與 tradeCounters（還價要求加人）排除這些球員；使用者自己的交易與釋出不受限。advanceSeason 帶到下一季。

## v3.9 維護

- tests/asset-version.test.js：dist（js、index.html）與 tests 的 `?v=N` 必須全部相同；dist 的模組 import、fetch、樣式表都要帶 `?v=`；頁尾版本（app.js 的 `<span>vX.Y · …`）要和 CHANGELOG 最新一筆相符（修補版 v3.8.1 可以顯示 v3.8），那一筆也要寫「資產版本號 v=N」。換版本時：dist 與 tests 的 `?v=` 一起改、更新頁尾、CHANGELOG 加一筆。tests 的版本號必須和 dist 相同，否則 Node 會載入兩份模組。
- 跨聯盟重複檢查：data_pipeline/check_cross_league.mjs 找出不同聯盟中生日相同、出身（world.originOf）相同、且至少一方是洋將的配對；名字無法跨語言比對，所以每組都要人工確認一次，記在 cross_league_reviewed.json（duplicates 或 different）。tests/cross-league.test.js 遇到沒確認過的配對就失敗。
- styles.css：有視窗（#modal-root .modal-backdrop）時，提示訊息 #toast 改到畫面上方（CSS :has），不再蓋住視窗底部的文字。不支援 :has 的舊瀏覽器維持原位置。
- fetch_asia_rosters.py 的 positions_note：中職不再寫「日職內外野細分守位」；roster_cpbl.json 的同一欄位同步修正（只改說明文字，generated_at 不變，不影響存檔）。
- 資產版本號 v=41。

## v4.0 平衡：豪華稅、電腦 GM

- engine.js：LUXURY_MARGIN=1.35、LUXURY_RATES=[.3,.5]；luxuryLine(s,data)＝球隊薪資中位數 × 1.35（取到 10 萬）；luxuryTax(over,streak)。
- engine.js nextDay：例行賽交易截止前 AI_DEADLINE_WINDOW=20 天內，每天 AI_DEADLINE_RATE=0.15 機率執行 aiDeadlineTrade：隨機挑一支爭冠隊（非使用者）用 findTradeProposal 向一支重建隊買人，成交照常寫 tradeLog 與新聞。aiOnly 聯盟也會跑。這會多消耗 random(s)，同種子的結果和 v3.9 不同。
- offseason.js startOffseason：w.offseason.luxury＝四個聯盟當季的門檻（以本季薪資算）；出價檢查與完成休賽季的課稅都用這個值。舊存檔沒有這欄時，luxuryLineOf 會現算。AI 到期續約機率：前 5 名 0.9。
- bidStatus：nextPayroll(w,datas,exceptId)（合約未滿用 pendingSalary 或 salaryFor；userControlled 用新年薪；userExpiring 中 keep 的用開價；加上其他出價者的 leagueSalary）＋這位的年薪，不得超過門檻 × BID_PAYROLL_LIMIT（1.2）。
- completeOffseason：rosters[team] 多了 pay（下季薪資）與 strategy。AI 出價：pay＋年薪超過門檻 × 1.05 就不出價；簽約金倍率依 AI_BONUS[strategy]。
- fundClubs(prev,next,data,line,bonuses)：取代 advanceSeason 在世界模式下算好的補助（advanceSeason 用的是行情薪資，因為當時 next.salaries 還沒設定）。grant＝max(0, min(薪資,門檻)＋2,000 萬×聯盟比例 − openingCash − carry)，carry＝本休賽季簽約金（只有使用者，AI 簽約金本來就不扣現金）＋上季 luxuryTax＋上季 luxuryOver。cash＝openingCash＋grant−tax。finance 多了 taxStreak、luxuryTax、luxuryOver、luxuryLine；有稅時 ledger 第一筆是 type 'tax'。
- nextUser.offseason.market.luxury＝{line, taxed:[{teamId,pay,over,tax,streak,rate}], mine}；繳稅會發新聞。
- 單一聯盟（非世界模式）的 advanceSeason 沒有改，仍然補滿到「薪資＋2,000 萬」。
- 模擬（MLB，每年拿七成現金砸簽約金）：v3.9 簽約金每年都會被補回（現金一直約 1.15 億）；v4.0 簽了 7,500 萬之後，下一個休賽季只剩約 1,800 萬能用，現金沒有變負。日職、韓職各模擬兩季，沒有球隊被課稅；測試檢查 AI 球隊薪資都在門檻的 1.6 倍以內。
- 資產版本號 v=42。


## v4.1 年度獎項與紀錄室

- dist/records.js（純函式，畫面在 app.js）。世界存檔頂層 w.records＝{version, since, seed, players, awards, retiredNumbers, hofBallot, milestonesSent, champions, hofYears, notices, pendingNumbers}。四個聯盟共用，以球員 ID 為鍵。makeWorld 建立；舊存檔由 restoreWorld 的 recordsOf 補上（例行賽中升級 since＝當年，否則下一年）。packWorld 原樣寫入，匯出／匯入一起帶走。
- players[pid]＝{name, league, teamId, no, seasons:[{y, lg, tm, b, p, war, pw, qb, qp}], awards:[{y, lg, id, sub?}], retired, hof, hofDropped, draft}。b、p 依 BAT_KEYS、PIT_KEYS 存陣列；war 是打擊＋投球，pw 是投手 WAR；qb、qp 表示當季達規定打席／局數（排行榜的 AVG、OPS、ERA 用）。compactRecords 把「退役滿 5 年、WAR < 3、沒得獎」的球員合併成每隊一筆（y: 0，n＝季數），單季排行榜略過這些列。季打席 < 30 且局數 < 10 的球員不建紀錄（已有紀錄的照常加）。
- 寫入時機：world.js 的 worldNextDay 與 finishWorld 在每個聯盟 nextDay 後呼叫 observeDay(w, league, before, datas, results)：例行賽 → 其他 phase 時 closeRegularSeason（awards[lg][year] 已存在就跳過＝冪等）；進入 finished 時記 champions[lg][year]；使用者聯盟例行賽中每天 dailyRecords（里程碑與隊史紀錄逼近／追平）。addLeague 的補跑不經過這裡。
- 獎項（chooseAwards）：sub 依 postseason.js 的 MLB_DIVISION／NPB_LEAGUE 分 AL/NL、CL/PL，其他聯盟整個聯盟。規定打席 ceil(3.1 × 球隊場數)、局數 1.0 × 場數；MVP 與賽揚獎要 60%。雜訊不用 random(s)，而是以 records.seed（新世界為 'seed|'＋比賽種子；v4.1.1 以前建立的世界含 createdAt）＋聯盟＋年＋球員 idHash，同一存檔重跑結果一致，也不改動比賽的亂數序列。結果另存 core（各隊當季 WAR 前 5 名，判斷冠軍主力）。新人王：虛構新人 rookieYear ≥ year−1；真實球員 2027 年 23 歲以下、之前在本遊戲 AB < 130 且局數 < 50。SAWAMURA＝{gs 12, w 5, era 2.8}。
- 影響：使用者聯盟本隊得獎改 s.fans.sentiment；s.clubAwards 給 front.js careerFacts（GM 紀錄 e.awards，career.js 成就 developedMvp）。syncHonors 把最近兩季的獎項寫進各聯盟 s.honors，engine.js honorBonus 讓 contractAsk 乘上 1.10／1.05。closeRegularSeason、completeOffseason 之後與 restoreWorld 都會同步。
- 通知：records.notices（awards、hof）與 pendingNumbers。app 的 noticeModal() 在模擬結束、關閉視窗與 render 時顯示；模擬迴圈遇到新通知會停下，所以例行賽最後一天停在頒獎視窗。背號決定的視窗不能直接關閉。
- 退休：completeOffseason 收集各聯盟 advanceSeason 的 retirees（多了 no＝背號）與沒拿到合約離開的自由球員，recordRetirements 寫 retired＝最後出賽年；符合 jerseyCase 的本隊球員進 pendingNumbers（decideNumber 處理：引退儀式 CEREMONY_COST × 聯盟薪資比例），電腦球隊自動退休。advanceSeason(s, base, {retiredNumbers}) 讓 rookie() 抽背號時避開；沒有退休背號時抽法與 v4.0 相同。offseason.js 的 depthPlayer 背號沒有避開（60 號以上）。
- 名人堂：startOffseason 在 finishWorld 後呼叫 hallOfFameVote(w, year, datas)（hofYears 防止重複）。資格：retired ≤ year−1、本遊戲 6 季以上；歸入季數最多的聯盟（homeLeague）。得票＝分數 ÷ HOF_SCALE[聯盟] × 75 ＋ 雜訊 ±8，上限 99。HOF_SCALE：美職 40、日職 34、韓職 32、中職 26（tools/sim-records.mjs 兩個種子各 15 季調整，見 CHANGELOG）。
- 畫面：側欄 page 'records'（手機底部列不放；從頒獎視窗、辦公室「歷年紀錄」的按鈕進入）。姓名按鈕 data-action="rplayer"：還在名單上就開一般球員卡，否則開 record-player 卡。球員卡多了 awardBadgeRow、careerTable、awardListHTML。新聞可帶 lines:[{text, own, pid}]（本隊加粗）。
- tools/sim-records.mjs（不在 npm test）：`node tools/sim-records.mjs 15 CPBL 7`，一季約 12 秒；設定 SIM_OUT 會把最後的 records 存成 JSON。
- tests/records-v41.test.js：模擬一個完整例行賽（NPB 使用者），另以合成資料測新人王、排行榜、名人堂；存檔大小以 10 年的合成紀錄＋一季真實世界檢查 < 1.5MB（gzip）。
- 資產版本號 v=43。

### v4.1 之後

- 中職名人堂入選仍偏少（15 季約 0–1 人）；如果玩家覺得太少，可再降低 HOF_SCALE.CPBL。

## v4.2 選秀與新秀培育

- dist/draft.js（選秀規則、報告、指名、新秀排名、重點培育）與 dist/draftnotes.js（球探評語，依能力最強／最弱的項目挑句子）。數字常數都在 draft.js 開頭：DRAFT_ROUNDS（美職 3、日職 4、韓職 4、中職 6）、CLASS_FACTOR 1.6、DRAFT_SOURCE、DRAFT_BONUS、ROSTER_CAP（42／70／70／90）、FREE_REPORTS 6、ASSISTANT_REPORTS 2、MAX_REPORTS 20、WISHLIST_MAX 10、FOCUS_MAX 3、FOCUS_COST。
- 狀態：startOffseason 在建好 w.offseason 後記 rosterStart（使用者球隊人數）並呼叫 openDraft → w.offseason.draft＝{version, year（下一季年份）, rng, leagues:{lg:{rounds, order, pool, picks, log, counts}}, scouted, reports, paid, wishlist, userLeague, userTeam, newsDone}。選秀用自己的 rng（random(d)），不動各聯盟季賽的亂數序列。pool 是完整的虛構球員物件，另帶隱藏的 draftPot（聯盟尺度真實潛力）與 draftSource；加入球隊時（draftees()）拿掉這兩個欄位，留 bloom 與 draftYear。其他聯盟在 openDraft 時就選完；使用者聯盟 runAI 選到輪到使用者為止，選完時發一則新聞（lines 列第 1 輪與本隊指名）。
- 報告：prospectReport(d, p)。誤差以 idHash(id,'draftpot'／'draftovr') 固定；5% 的人誤差 ±12–16；派球探後潛力 ±3（縮放並截斷）。評等以聯盟尺度報告值判斷（A ≥72、B ≥64、C ≥57），畫面區間用 worldRating 換成世界尺度後再 g100。電腦球隊的誤差 idHash(pid,'draftai|'+teamId) ±5；助理（assistantChoice）用使用者看到的報告，加上依 skill 的小誤差，style 決定重潛力或重即戰力。
- 完成：completeOffseason(prev, bases, opts) 先 autoDraft（願望清單 → 助理）補完使用者的順位。draftees(w, retiredNumbers) 依順位產生球員、背號避開退休背號、簽約金 draftBonus、年薪 minSalary、合約 1 年。使用者球隊在自由市場與缺守位補人後，人數＋本隊指名 > rosterLimit（max(ROSTER_CAP, rosterStart)）就丟出錯誤；opts.autoRelease（advanceWorld、jobs.startIdleSeason、部分舊測試用）改為依序放掉能力最低、30 歲以上合約到期者（保留本休賽季續約與簽下的人）。簽約金與重點培育費經 fundClubs 的 costs 參數在新球季扣款並寫收支（type 'draft'／'focus'，在豪華稅之後、補助之前列出）；不放進 carry，所以董事會不補。
- advanceSeason(s, base, {draftees, settle, retiredNumbers})：有 draftees 時不再呼叫 rookie()（退役補人與每隊 2 人都關掉），老化後加入 draftees，再呼叫 settle（offseason.js settleRosters：退休後缺守位用 depthPlayer 補，電腦球隊超過 ROSTER_CAP 時放掉能力最低、30 歲以上、合約 ≤1 年的人，不會造成缺守位）。沒有 draftees 時行為同 v4.1（舊存檔休賽季中升級，o.draft 不存在，nextUser.offseason.legacyDraft＝true）。
- 成長（advanceSeason，25 歲以下）：developmentGrowth 依 bloom 調基本成長（early 19–22 +1、23 起 −1；late ≤21 −1、23–26 +1），成長截在 developmentPotential。growthBonus 用另一條種子亂數（idHash(年|聯盟|球隊,'grow')）：上季 PA ≥200 或 outs ≥150 有 70% +1、重點培育 60% +1～2、grinder +10%、s.breakthrough 保證 +1。21–23 歲 8% 潛力 +3～6、5% −3～6，本隊發新聞。s.breakthrough 由 engine.js applyClubhouseChoice 在 rookie_breakthrough 劇情處理後寫入。s.focusPlayers 隨 advanceSeason 帶到下一季，completeOffseason 之後只留仍是新秀、仍在本隊的人；recover() 對 focusPlayers 的體力恢復 ×0.95。stories.js traitsOf：有 draftYear 的球員 24 歲以下也算 rookie。
- 紀錄：recordDraft 寫 records.draft[lg][year]＝[{round, pick, teamId, pid, name, report:{grade, pot, ovr}, user?}]，以及 records.players[pid]（還沒出賽也建，seasons 為空）.draft＝{y, lg, round, pick, tm, user?}。draftLine 給球員卡。closeRegularSeason 在 s.clubAwards 的 MVP 標 drafted（本 GM 選進），並算 s.draftHits（本 GM 第 3 輪後選進、生涯 WAR ≥15 的人）；front.js careerFacts 帶進 GM 紀錄，career.js 成就 draftedMvp、sharpEye。新人王照 v4.1：rookieYear＝選秀年份（＝第一個球季）。
- 畫面（app.js）：休賽季頁分頁 offTab（合約與市場／選秀），draftPanel、rosterBanner、offseasonReady；roster-limit 視窗（助理建議：到期者不續約，其他 releaseInOffseason）與 draft-confirm 視窗。紀錄室加「歷屆選秀」（draftHistoryPanel）與「新秀排名」（prospectsPanel，只看使用者聯盟，潛力用 potential(p,s)）。球員卡：draftLineHTML、focusButton。
- tools/sim-draft.mjs（不在 npm test）：`node tools/sim-draft.mjs 15 CPBL 7`，每季印各聯盟人數（最少／平均／最多）、各隊前 26 人平均、全聯盟平均。結果見 CHANGELOG v4.2。tools/sim-records.mjs 改用 autoRelease。
- tests/draft-v42.test.js（11 項）：日職使用者的一個完整球季。舊測試直接呼叫 completeOffseason 的地方改帶 {autoRelease:true}（日職、中職球隊加上選秀會超過上限）；tests/offseason.test.js 的存檔字串上限 3.0MB → 3.1MB（選秀紀錄約 +80KB）。
- 資產版本號 v=44。

## v4.3 國際賽：開季前交流賽與亞洲職棒大賽

- dist/intl.js。所有跨聯盟比賽都在「沙盒」裡打：makeSandbox 複製兩隊（或三隊）球員，建一個臨時賽季（league 'INTL'，自己的 rng、condition、batting、pitching），用 engine.simulateGame（postseason:true）比賽，用完就丟。正式聯盟的戰績、成績、體力、傷病、手感、合約都不變（tests/intl-v43 比對前後狀態）。真實聯盟受傷的球員在沙盒裡也不上場。
- 能力本來就是世界尺度（toWorldScale），沙盒不再換算。校準工具 tools/sim-interleague.mjs（不在 npm test），結果寫在 CHANGELOG。
- 亞洲職棒大賽：startOffseason 在 finishWorld 之後呼叫 playAsiaSeries。日職、韓職、中職冠軍單循環（日韓、韓台、日台各一場，主辦國球隊是主場），前兩名一場冠軍戰（預賽第一是主場）。同勝敗依失分，再相同抽籤。主辦國 asiaHost(year) 依年份輪替。大賽期間體力延續，每天 +20。
  - 使用者球隊參賽：rec.notices 加 {type:'asia'}（app.js asiaNotice）、輿情 +6／+2／0、s.gm.history 當年那筆寫入 asia（1 冠、2 亞、3 季），career.js 的 seasonRecord 帶出 asia，成就「亞洲之王」。冠軍獎金 asiaPrize（US$12M × LEAGUE_PAY）存在摘要的 prize，completeOffseason 在董事會補助之後加進新球季現金與收支（type 'prize'），不會被補助抵掉。
  - intl.js 不可 import front.js：front.js 一載入就註冊 engine.HOOKS，會改變只載入 offseason.js 的測試與工具的行為。GM 生涯直接讀 s.gm.history。
- 開季前交流賽：completeOffseason 最後呼叫 playExhibitions（新球季已建立）。使用者球隊對其他三個聯盟各抽一隊打一場，存在新球季 s.exhibition（首頁在第 0 天顯示卡片）；其他球隊三輪隨機配對（不同聯盟），只記聯盟對聯盟勝場 matrix。新聞標明遊戲模擬、不計戰績。
- 紀錄存在 records.intl = {asia:[], exhibitions:[]}（intlOf 為舊存檔補上），各保留最近 40 年。每年只打一次（同年已有就略過）；休賽季中才升級的存檔，該年不辦亞洲大賽。
- 紀錄室新增「國際賽」分頁：亞洲大賽（可選年份：名次、預賽戰績、每場逐局比分、MVP、歷屆冠軍）與交流賽（本隊每年三場、聯盟對戰表）。

## v4.3.1 虛構球員標記與新秀潛力

- 名字：draft.js makeProspect、engine.js rookie、offseason.js depthPlayer 產生的球員名字後加 *（不再加全形括號標記）。去重與名字連結的 regex 都是 /（.*）$|\*$/。資訊卡依 id 前綴（sim:／draft:）寫「虛構新人（遊戲生成）」，其他 simulated 球員寫「虛構球員（遊戲生成）」。
- 選秀潛力 draftPot（聯盟尺度）：3% 62–70、15% 54–61、82% 40–53；GRADE A 62／B 54／C 47。新產生的候選人帶 ceilingModel:2。
- engine.js rookieFutureValue／rookieCeiling（補位新人，v4.2 起世界存檔已不產生）：45% 38–41、30% 42–46、16% 47–50、7% 51–56、2% 57–64，換成世界尺度且不低於目前 overall＋1～3。
- world.js restoreWorld：unpackPools 之後先 retagGenerated（整個存檔字串中的舊標記換成 *），再 recalibratePotential：playerPool 中沒有 ceilingModel 的 sim: 依 id 雜湊重抽、draft: 的 developmentPotential 減 10×聯盟 spread（不低於目前 overall）；offseason.draft 各聯盟 pool 的 draftPot 減 10、developmentPotential 同上。處理後設 ceilingModel:2，所以只做一次。

## v4.3.2 自動先發的最佳化

- engine.js bestNine(pool,val)：對 9 個守位做位元 DP（2^9 狀態 × 打者數），找出合法守位下總值最高的九人與守位。每人在守位的值＝val×(1−w)＋defenseAt×w（w＝OVR_DEF_WEIGHT），DH＝val−2；只考慮 positionsOf 列出的守位。
- autoLineup 先用 bestNine；名單上沒人能守某個位置時，改用 bestNine 的緊急模式（捕手以外的位置可由沒列該守位的打者守，扣 12 分，同 assignFielding 的緊急守位），仍不行才退回舊演算法。
- assignFielding 在沒有 preferred（玩家指定守位）時直接回傳 bestNine 的守位（先正常、再緊急；opts.strict 不用緊急）；有 preferred 時仍走原本的增廣路徑與防守交換，所以玩家手動守位與交易後原位替換不變。
- 過去的增廣路徑演算法只保證可行配對，會在 DH 或後段守位把強打擠下、拉進弱的補位球員（MLB 種子 77 開季時 240 個守位中 23 個有明顯更好的板凳球員）。gm.js 的 teamProfile／bestLineup 都用 autoLineup，所以一起修正。

## v4.4 球季長度與傷病

- w.seasonMode（full／half）決定各聯盟場次：engine.js 的 gamesFor(league,mode)、REAL_GAMES。makeSeason 第 4 個參數與 advanceSeason 的 opts.games 是場次；直接呼叫 makeWorld／makeSeason 的預設仍是半季 81 場（測試與工具用），app 開新遊戲預設 full。沒有 seasonMode 的舊存檔在 restoreWorld 補成 full，只影響下一季。
- SEASON_GAMES=81 是所有係數的校準基準。gameShare(s)=81／本季場次，「每季總量應固定」的項目都要乘或除以它；新增與場次有關的門檻時照做。季後賽收入不縮放。
- makeSchedule(ids,length)：30 隊 81 場維持舊演算法（舊存檔相容），其他用 roundRobinSchedule；偶數場次主客場完全相等。
- 傷病：nextDay 在比賽後呼叫 rollInjuries，機率 INJURY_RATE × gameShare × injuryRisk。以週計算，weekGames(s)=場次／26。condition.injury 是剩餘比賽日，999 表示整季報銷（isSeasonEnding），injuryName 是傷名；顯示一律用 injuryText(s,c)。
- 傷病用獨立種子 s.injuryRng（mulberry32）。不可改用 random()：xorshift 在抽到極小值後，下一個數也偏小，會讓傷勢分級失真。
- 紀錄室每季資料多了 sg（場次，81 場時省略）；careerTotals().nwar 是換算成 81 場的 WAR，名人堂、退休背號與慧眼用它判斷，畫面顯示仍是實際 WAR。

## v4.5 歷史名將

- dist/legends.js：名單 LEGENDS（世界尺度能力值）、drawLegends(w,datas)、legendPlayer、legendAge（真實巔峰年齡限制在 25–30 歲）。資料來源見 docs/LEGENDS.md；增刪名單時兩邊一起改。
- w.legends：true／false 由開局決定；undefined 表示 v4.5 之前的存檔，「存檔與設定」會顯示加入按鈕（join-legends）。w.legendsUsed 是已被簽下過的 id，不再出現。
- startOffseason 抽人（LEGEND_CHANCE 每聯盟每年 25%，LEGEND_MAX_ACTIVE 2），放進該聯盟 playerPool、ownership 為 'FA'，再進 freeAgents。沒人簽的由 completeOffseason 既有流程移除。抽籤用 mulberry32，種子為世界種子＋年份＋聯盟，不影響其他亂數。
- id 開頭是 legend:，用 engine.js 的 isLegend(p) 判斷。storyContext 與 storyEvent 排除名將；新增任何以真人為主角的場外事件時也必須排除。rookieEligible 排除名將。
- 標記：styles.css 依 data-id^="legend:" 自動加在球員按鈕前；球員卡標題用 legendTag(p)。
- 資產版本號 v=52。
