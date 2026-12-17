# サイトの作り方

- 作成: 2026-10-12
- こどもおくすりサポートは、2 つの部分でできている

| 部分 | 中身 | 作り方 | 置き場所 |
|---|---|---|---|
| アプリ | 薬を選ぶ、混ぜていいか、飲ませ方のコツ、おくすり記録、のめた！スタンプ | `index.html` と `data.js` の 2 ファイル。サーバーなし | このリポジトリ（GitHub Pages で公開している。https://koshihara-pharm.github.io/boot_camp/ ） |
| 読み物ページ | なぜつくったか、できること、飲ませ方のコツ、混ぜるときの基本、記録と安全、つくった人、出どころ | Notion で書き、Wraptas で Web サイトにする | Notion「こどもおくすりサポート」（非公開の下書き）→ Wraptas |

読み物ページは、検索や SNS から人が入ってくる入口。そこからアプリへリンクする（docs/04 の「先に役立つものを見せる」、CLAUDE.md の「まず人を集める」）。

読み物ページの作り方は、ユーザーの別リポジトリ homepage_small_business（薬局向け Web 制作。非公開）の「フェス型ペライチ」（`templates/format_event-onepage.md`、`.claude/skills/build-event/SKILL.md`）にならった。

---

## 1. アプリ（index.html と data.js）

### ファイル
- `index.html`: 画面と動き。見た目の色は先頭の `:root` で決めている（青緑の地、黄色のスタンプの丸）。ダークモードにも対応
- `data.js`: 中身のデータ
  - `SOURCE`: 混ぜていいかの元資料（資料名、改訂日、URL）
  - `FOODS`: 食べ物 12 種類（元資料の列の順）
  - `DRUGS`: 薬 33 種類。`foods` は飯塚病院の表の記号（`o` ○、`x` ×、`ox` ○/×、`ov` ○/▼、`xv` ×/▼、`-` データなし、末尾 `*` はメーカー推奨）。飯塚病院の表にない薬は `foods: null`
  - `NCCHD_SOURCE`、`NCCHD_FOODS`、`NCCHD_ROWS`: 2 つ目の表（国立成育医療研究センター 2018年）。`drug` がアプリの薬の名前、記号は `o` ●、`s` ▲ 変わらない、`x` ×、`-` データなし
  - `HOWTO`: 飲ませ方のコツ（出どころつき）
  - `STAMPS`: スタンプの絵

### よくある変更
| やりたいこと | 直す場所 |
|---|---|
| 薬を足す | `data.js` の `DRUGS` に 1 件足す。記号は元資料と照らし、薬剤師が確認する（docs/07） |
| 飲ませ方のコツを足す・直す | `data.js` の `HOWTO`。出どころの URL を必ずつける |
| スタンプの絵を変える | `data.js` の `STAMPS` |
| 色を変える | `index.html` の `:root`（明るい画面）と、その下の 2 か所（暗い画面） |

`data.js` を直したら、`index.html` の `<script src="data.js?v=日付">` の日付も、その日に変える。変えないと、ブラウザが前に読んだ古い `data.js` を使い続け、直したことが画面に出ない（2026-10-26、一般名を足したときにつまずいた）。

### 端末の中に残すもの
- 最近見た薬（3つ）とブックマークした薬（5つまで）の名前だけを、ブラウザの中（localStorage の `recent-drugs-v1` と `saved-drugs-v1`）に残す。サーバーにも GA4 にも送らない（2026-11-07）
- 前にあった服用中の薬の記録とスタンプ（`okusuri.meds.v1`、`okusuri.stamps.v1`）は、2026-10-25 に外した

### 動作の確かめ方（Claude Code に頼むとき）
- スマホの幅（390px）のブラウザで、次を通しで操作して確認する
  1. 薬を探す（ひらがなでも見つかる）→ 薬のページで、味、混ぜていいか、飲ませ方のコツが出る
  2. 「この薬を『おくすり記録』に入れる」→ 時間・量・日数を入れて追加
  3. 「のめた！」を日数 × 回数ぶん押す → 最後に「さいごまで のめたね！」
  4. 「家族に」「保育園に」の文章が出る。「LINEで送る」のリンクができる
  5. 再読み込みしても記録が残っている
- 横にはみ出していないこと（ページの幅が画面の幅と同じ）

### プレビュー（自分だけが見る）
- claude.ai のアーティファクト（https://claude.ai/artifact/VdxY8vxHE5Mo1Wf6y7bLTX ）。`index.html` から `<!doctype>`・`<html>`・`<head>`・`<body>` の外枠を外し、`data.js` と一緒に載せている。Claude に「アーティファクトも更新して」と頼むと、同じ URL のまま新しくなる

### 公開（誰でも見られる）: GitHub Pages
- **公開している**（2026-10-25 に確かめた）: https://koshihara-pharm.github.io/boot_camp/ 。`main` ブランチの `/ (root)` を出している
- 設定の場所: GitHub のリポジトリ画面 → Settings → Pages（Source は「Deploy from a branch」、Branch は `main`、フォルダは `/ (root)`）

更新のしかた:
1. 作業ブランチで直す
2. main にまとめる（Claude にプルリクエストを作ってもらい、GitHub の画面でマージ）
3. 数分後に、上の URL に反映される
4. main にまとめる前に、docs/07 のデータ確認を済ませる。病院の表はまるごと載せず、docs/07 の「資料の使い方の方針」の形にする（許可は頼まない。2026-10-18 ユーザー決定）

---

## 2. 読み物ページ（Notion + Wraptas）

### Notion のページ
- 「こどもおくすりサポート」: https://app.notion.com/p/3f7d62ff1e0081cda91ce9afe80f7d36 （2026-10-12 作成。今は非公開の下書き）
- 構成（上から）: ヒーロー（キャッチ＋説明＋カード3つ）→ WHY なぜつくったか → FEATURES できること → HOW TO 飲ませ方のコツ → MIX 混ぜるときの基本 → SAFETY 記録と安全について → ABOUT つくった人 → SOURCES 出どころ → 編集メモ（トグル。公開前に消す）

### 書き方のきまり（homepage_small_business の型と同じ）
- 見出し 2 は `<span color="blue">英字</span>和文` の 2 階建て。Wraptas はこの見出しごとにセクションを分け、背景を交互に変える
- 絵文字のアイコンは使わない（ページアイコン、コールアウトのアイコンも）。コールアウトは色だけで意味を分ける
  - 青: アプリを開く（主な行き先）、緑: 飲ませ方、紫: つくった人、オレンジ: できること、灰: 注意書き
- 事実（数字、調査、薬の情報）は出どころのあるものだけ。分からないことは `【要確認】` と書き、末尾の編集メモに並べる
- 医療のページなので、治ることを約束する言い方、割引やキャンペーン、体験談の「効いた」は載せない
- 内部向けのリンク（社内の Notion、営業の資料）は載せない

### Wraptas に載せる
見た目の CSS とツールの設定は、このリポジトリの `wraptas/` にある。

| ファイル | 中身 |
|---|---|
| `wraptas/okusuri-theme.css` | 読み物ページの CSS。フェス型の CSS をコピーし、色（青緑と黄）と書体（Zen Maru Gothic）だけ変えた。`--accent` と `--ink` で着せ替えられる |
| `wraptas/tasks.okusuri.json` | homepage_small_business の `tools/wraptas/apply.mjs` 用の設定（ひな形） |

手順:
1. **公開先を決める**: sumobiji-ph.jp の下（例 `/okusuri`）に置くか、別の Wraptas サイトを作るか（別サイトは月額がかかる。薬局向けの事業とは見せ方が違うので、どちらがよいかは要相談）
2. **Notion で「Webで公開」をオンにする**: 公開先のサイトの Notion の公開ツリーの下にページを移す（または Notion の共有メニューから Web 公開）。`notion.site` の URL で開けることを確かめる
3. **設定ファイルを用意する**: `wraptas/tasks.okusuri.json` を homepage_small_business の `tools/wraptas/` にコピーし、`<>` の所（サイト名、siteId、notion.site の URL、CSS の場所）を埋める
4. **試しに流す**: `node apply.mjs tasks.okusuri.json --dry` → スナップショットで確認
5. **本番**: `node apply.mjs tasks.okusuri.json`。反映は 5 分ほどかかる
6. **検品**: `node typocheck.mjs <公開URL> 1280` と `… 390`（日本語の折り返しの崩れ、はみ出し）→ `node snapshot.mjs <公開URL> okusuri_sp 390` で目で見る。シークレットウィンドウ（ログインなし）とスマホの実機でも開く
7. **アプリへのリンクを入れる**: GitHub Pages の URL が決まったら、Notion のヒーローの「アプリを開く」に入れ、編集メモの該当行を消す

手作業でやる場合は、Wraptas の管理画面 → ページ設定 → パーマリンクを追加 → 「このページ専用の追加CSS」に `okusuri-theme.css` の中身を貼る。サイトデザイン編集の「セクションを区切るブロック」が h2 になっていること。

---

## 3. 公開前のチェックリスト

- [ ] docs/07 のデータ確認（25 種類の記号は 2026-10-13 に Claude が全マス照合済み。薬剤師が主な薬だけ見る。飲ませ方のコツ 5 つは出どころを開いて確かめる）
- [ ] 病院の表をまるごと載せていないか（docs/07 の「資料の使い方の方針」。許可は頼まないと 2026-10-18 に決めた）
- [ ] 国立成育医療研究センターの表の読み取り（18 種類 × 10 列）を薬剤師が確かめる（docs/11）
- [ ] サイトの名前を決める（仮: こどもおくすりサポート）
- [ ] 個人情報が入っていない（子どもの本名、病院名、勤め先の情報。サンプルは架空）
- [ ] スマホの実機で、アプリと読み物ページの両方を開く
- [ ] 読み物ページの編集メモを消す

---

## 4. 薬局ごとのリンクと QR（2026-12-16）

薬局オーナー向けの売り方（月3,000円。メインのチャットで 2026-12-13〜16 に決めた）のための仕組み。サイトは1つのまま、入口だけ薬局ごとに分ける（つながる薬局と同じ考え方）。

| もの | 場所 |
|---|---|
| 薬局の一覧（ID、名前、LINE の友だち追加 URL） | `pharmacies.js` |
| 薬局ごとのリンク | `https://koshihara-pharm.github.io/boot_camp/?ph=ID` |
| 薬局ごとの QR（中身は `?ph=ID&from=qr`） | `yakkyoku/qr/ID.png`（`python3 tools/yakkyoku_qr.py ID` で作る） |
| 薬局に置く掲示物（A5 たて） | `yakkyoku/poster.html?ph=ID` をブラウザで開いて印刷 |
| 薬局オーナー向けの売り込みページ（LP） | `yakkyoku/index.html`。Notion の下書きと同じ中身。初期費用・税・契約期間・問い合わせ先は「決まり次第」と書いてある。公開前の見本なので `noindex`（売り始めるときに外す） |

- `?ph=ID` で開くと、画面の下に「（薬局の名前）のLINEで相談する」ボタンが出る。ID はこの端末の中（localStorage の `pharmacy-v1`）にだけ残すので、次に `?ph` なしで開いても同じボタンが出る。別の薬局の QR で開くと、その薬局に変わる
- `?ph` なしで開いた人には、今までどおり何も出ない
- 見本は `demo`（見本薬局）。LINE の URL が空なので、押すと「見本です」と説明が出る
- 薬局ごとの開かれた数は、GA4 の「ページパスとクエリ文字列」で `ph=ID` と入れると見られる（docs/26 と同じ見方）

薬局を1つ足す手順:
1. 薬局から、LINE公式アカウントの友だち追加の URL（`https://line.me/R/ti/p/@xxxx`）をもらう
2. `pharmacies.js` に1行足す（例 `komae: { name: "こまえ薬局", line: "https://line.me/R/ti/p/@xxxx" },`）。`index.html` と `yakkyoku/poster.html` の `pharmacies.js?v=` の日付も変える
3. `python3 tools/yakkyoku_qr.py komae` で QR を作る
4. main にまとめて公開したあと、`…/boot_camp/yakkyoku/poster.html?ph=komae` を開いて印刷する。QR はスマホで読んで、ボタンの行き先がその薬局の LINE になっているか確かめる
