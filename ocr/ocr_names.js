// 読めた行から「薬の名前」だけを取り出して、画面に出せる一覧にする（見本。2026-12-28 ユーザー「読み取った薬の名前を出して、照合しましたと分かるように」）
// サイトにない薬（錠剤・テープ・シロップなど）の名前も出す。ちゃんと読めていることが、見て分かるように。
//   ・出すのは、名前と形（「クラリスDS」「アルマール錠」）まで。濃さや量の数字は出さない（読みまちがえた数字を見せると危ないため）
//   ・よくある読みまちがい（锭 → 錠、カブセル → カプセル、7ルマール → アルマール など）だけを直す。ほかは、読めたまま。名前をあてずっぽうで直さない
//   ・「一般名：…」「替)…」の行は、すぐ上の薬の別の呼び名なので、別の薬として出さない
// ocr_scan.js（写真）と try_ocr.html（貼りつけた文字）の両方で使う。どこにも送らず、残さない。
(function (root) {
  "use strict";
  const KANA = "ァ-ヺー", KANJI = "一-鿿々";

  // ---- 読めた文字を、見せられる形にそろえる ----
  // カタカナにはさまれた、形のそっくりな字（力口ナ—ル → カロナール）
  const LOOK = { 力: "カ", 口: "ロ", 二: "ニ", 工: "エ", 夕: "タ", 卜: "ト", 八: "ハ", 千: "チ", 于: "チ", 才: "オ", 一: "ー", "—": "ー", "–": "ー", "-": "ー", "‐": "ー", "−": "ー", "─": "ー", "━": "ー", へ: "ヘ", べ: "ベ", ぺ: "ペ", り: "リ", も: "モ", せ: "セ", や: "ヤ" };
  const isKana = (c) => !!c && ((c >= "ァ" && c <= "ヺ") || c === "ー"), isKanji = (c) => !!c && c >= "一" && c <= "鿿";
  function tidy(text) {
    let s = String(text).replace(/[゛゜°º˚“”"'’‘`´]/g, "").normalize("NFKC").replace(/\s+/g, " ").trim();
    // 名前の前についた見出し（薬袋の「［薬品名］カロナール細粒」）は取る。区切りの記号がないときは、すぐ後ろがカタカナのときだけ（2026-12-28）
    s = s.replace(/^[\[(【〔「\s]*(?:医?[薬莱菜茱楽][品剤]名|お[薬莱菜茱楽]の名前|[薬莱菜茱楽]名|商?品名)(?:[\])】〕」:\s]+(?=[ァ-ヺｦ-ﾟ一-鿿A-Za-z])|(?=[ァ-ヺ]))/, "");
    s = s.replace(/锭/g, "錠").replace(/颗/g, "顆").replace(/剂/g, "剤").replace(/汤/g, "湯").replace(/[總総总紹绍組组绪緒紐第输輸]粒/g, "細粒").replace(/[工IlT]キ(?=ス|顆粒|散|錠)/g, "エキ").replace(/エキ(?=顆粒|散|錠)/g, "エキス").replace(/^([^ァ-ヺ一-鿿]*)(?:[ツ仏]ム[うラ]|ツ[うラ]|ム[うラ]|ツム|ラ)(?=[一-鿿]{2,}(?:湯|散|飲|丸|料|膏))/, "$1ツムラ").replace(/太虎堂の/g, "太虎堂").replace(/骸/g, "酸");
    for (let k = 0; k < 2; k++) { // 直した字のとなりも直せるように、2回見る
      let o = "";
      for (let i = 0; i < s.length; i++) {
        const c = s[i], r = LOOK[c], p = o[o.length - 1], n = s[i + 1];
        // のばす音は、前も後ろもカタカナのとき（「リンデロン-VG」「1-2」は、そのまま）。ほかの字は、前か後ろがカタカナのとき（「ムコス夕錠」のように、形の言葉の前も）
        o += r === undefined ? c : r === "ー" ? (isKana(p) && isKana(n) ? r : c) : (isKana(p) && (!isKanji(n) || LOOK[n] !== undefined || /^(?:錠|散|細粒|顆粒|小児|配合|軟膏|液|坐)/.test(s.slice(i + 1)))) || (isKana(n) && (!p || !isKanji(p) || LOOK[p] !== undefined)) ? r : c;
      }
      s = o;
    }
    return s.replace(/(^|[^0-9A-Za-z.])7(?=[ァ-ヺ])/g, "$1ア") // 「7ルマール」→「アルマール」
      .replace(/カ[プブフ]セ[ルレ]/g, "カプセル").replace(/[ドト]ライ ?シ?ロ[ッツ][プブフ]/g, "ドライシロップ").replace(/シロ[ッツ][プブフ]/g, "シロップ").replace(/テー[プブフ](?=[0-9「 (]|$)/g, "テープ")
      .replace(new RegExp("([" + KANA + "])星(?=\\d| |$)", "g"), "$1錠") // 「アルマール星10」→「アルマール錠10」
      .replace(/(^| )([がか])(?=[ァ-ヺ])/g, (_, a, c) => a + (c === "が" ? "ガ" : "カ")) // 「がナトン錠」→「ガナトン錠」
      .replace(new RegExp("([" + KANA + "]) ?(?:D[S5]|[Oロ0]S)(?=\\d|%| |$)", "g"), "$1DS").replace(/0D(?=錠)/g, "OD"); // 「ムコダインロS50%」→「ムコダインDS50%」
  }

  // ---- 1行の中の、薬の名前 ----
  // 名前のおわりになる、形の言葉
  const FORM = "(?:[散丸飲湯]料?エキス(?:顆粒|細粒|散|錠)|口腔内崩壊錠|チュアブル錠|分散錠|OD錠|ODフィルム|配合錠|錠|カプセル|ドライシロップ|シロップ用|シロップ|DS|細粒|顆粒|微粒N?|内用剤|散剤|散|内用液|うがい液|[耳眼鼻]科用液|吸入液|外用液|軟膏|クリーム|ローション|テープ|パップ|点眼液|点鼻液|点耳液|坐剤|坐薬|ゲル|エアゾール|エアー|インヘラー|吸入粉末剤|浣腸|トローチ|ゼリー|ワセリン|原末|粉末|末|液)";
  const AFTER = "(?:小児用|幼児用|乳幼児用)";
  const MIDDLE = new RegExp("\\d+(?:\\.\\d+)? ?(?:%|mg|μg|g) ?(?=(?:徐放[A-Z]{0,2}|腸溶性?|粒状|小児用)?" + FORM + ")", "g"); // 名前と形の間にある、濃さ・量（「カルボシステイン5%シロップ」）。名前には入れない
  const NAME = new RegExp("([" + KANA + KANJI + "A-Za-zα-ω0-9ぁ-ん・\\- ]{1,32}?)(" + AFTER + "?" + FORM + "(?:LD|HD)?" + AFTER + "?)", "g");
  // 薬の見た目や、種類の言葉（「フィルムコート錠」「硬カプセル」「無色澄明の液」）。薬の名前ではない
  const LOOKS = /^(?:フィルムコ.ト|フィルムコ.ティング|フィルム|コ.ト|コ.ティング|チュアブル|トロ.チ|硬|軟|糖衣|特衣|素|裸|徐放|徐放性|腸溶|腸溶性|口腔内崩壊|割線|.{0,4}色|透明|澄明|粘着|微|外用|内用|内服|貼付|点.|吸入|うがい|坐|座|頓服|粉|液|配合|エキス|水|薬|服用|処方|小児用|散|錠|OD|の|塩|酸塩|塩酸塩|酸塩水和物|塩酸塩水和物|水和物)+$/;
  // すぐ上の薬の、別の呼び名の行（「一般名：…」「←替)…」「変更前:…」、行ぜんぶが（…）のもの）
  const SECOND = /[一ー]?般名|[一ー]般 ?[:)]|^.{0,3}[替代]\)|代替|成分名|先発|後発品[】\])]|変更前|^\([^()]*\)?$/;
  const SOFT = /[【\[(]般[】\])]/; // 「【般】…」。上に薬の名前があれば別の呼び名、なければ、それが名前
  const SOLID = /錠|カプセル|テープ|パップ|軟膏|クリーム|ローション|坐剤|坐薬|ゲル|液|エアゾール|トローチ|ゼリー|(?:^|[^イ])シロップ(?!用)/; // 粉でない形（「ドライシロップ」「シロップ用」は粉）
  const POWDER = /細粒|顆粒|微粒|散|ドライシロップ|シロップ用|DS|末$/; // 粉の形
  const USAGE = /[朝昼夕回日食寝毎]/; // 飲み方の行（「朝昼夕1回1錠」）。国の薬のリストに、この字の入る名前はない
  const NOTNAME = /ジェネリック|医薬品|後発|先発|薬品名|お薬|くすり|効能|用法|外用|内服/; // 2行に分かれた名前の、上の行にはならない言葉
  // 名前のすぐ後ろが、文の続き（「…錠20mgには後発品は存在し」「…細粒は」）。注意や説明の文なので、名前の行ではない
  const TALK = /^[^ぁ-ん]{0,14}(?:には|は|が|を|に|の|と|で|も|や|など|から|、|。)/;
  const TALK2 = /です|ます|ません|下さい|ください|。/;
  // 字がまざりすぎた名前（「シ1ア林ス」「fリン」「モンテル外」「加林ステイ」）。読みまちがいなので、サイトの薬に当たっていなければ、名前としては出さない（「うまく読めない名前」とだけ出す）
  //   （ありえない小さい字の並び「ムョ」、ひらがなのまざった「わガリン」、英字と数字だけの「t3-M」、カタカナのあとに英字と漢字が続く「メイP外HMS」も）
  const BROKEN = /[ァ-ヺー][A-Z]{1,3}[一-鿿]|[ァ-ヺー]\d+[ァ-ヺー]|[a-z][ァ-ヺー]|[ァ-ヺー][a-z]|[ぁ-ん]|^[ッャュョァィゥェォーン]|[^キシチニヒミリギジヂビピフデテヴ][ャュョ]|^[A-Z]*[a-z\d][A-Za-z\d\-]*(?:配合)?$|[ァ-ヺー][一-鿿]?(?![酸塩末湯散丸去工])[一-鿿](?=[ァ-ヺー])|[ァ-ヺー\-](?![酸塩末湯散丸])[一-鿿]$/;
  const HEAD_OK = /^[一-鿿]*(?:強力|[酸化質燥用方液新水性状製成湯末降塩児人然型素剤薬濃希単純味親散丸華鉛合工砂扇草和炭])$/; // カタカナの前に付いてよい漢字（重質酸化マグネシウム、強力ポステリザン）
  const isBroken = (h) => { const m = h.match(/^[一-鿿]+(?=[ァ-ヺー])/); return BROKEN.test(h) || (!!m && !HEAD_OK.test(m[0])) || (/\d/.test(h) && !/^\D+[A-Z]\d+$/.test(h)); }; // 数字がまざる名前（「比3-配合」）も、読みまちがい。「ビタミンB6」の形はよい
  const count = (s, re) => (s.match(re) || []).length;
  // 名前の形はくずれているが、後ろの濃さや量（「…2%」「…100mg」）は読めている行（「汉主100mg」「好-7N錠10mg」）。飲み方・別の呼び名・見た目の記号の行と、前の行の続き（「カタ」5mg」）は、ちがう
  const DOSE = /^(?=[^\d]*[ァ-ヺ一-鿿A-Za-z])[^「」【】:：。、]{2,24}?\d+(?:\.\d+)? ?(?:mg|μg|%)/, NOTDOSE = /[朝昼夕回日食寝毎]|記号|成分|用法|合計|総量/;

  // 1行から、名前を1つ取り出す。なければ null
  // 返すもの: { name（名前と形）, head（形の言葉をのぞいた所）, strong（すぐ後ろに数字や「 がある = 名前の行らしい）, broken（字がまざりすぎている） }
  function nameIn(text) {
    const s = tidy(text).replace(/^(\d{1,2} )?\d+(?:\.\d+)?(?:mg|μg)(?=[ァ-ヺ])/, "$1").replace(MIDDLE, "");
    if (s.length < 3) return null;
    NAME.lastIndex = 0;
    let m;
    while ((m = NAME.exec(s))) {
      // 名前のはじまり: 前の番号（「1 」「No.2」）を取り、空白で切れているときは、形の言葉にいちばん近いかたまりを使う
      const parts = m[1].replace(/^(?:No)?[\d\s.・\-]+(?=\D)/i, "").split(" ").filter(Boolean);
      if (!parts.length) continue;
      let head = parts[parts.length - 1].replace(/^[・\-]+/, "");
      if (/錠|カプセル|エアゾール|エアー|インヘラー|吸入/.test(m[2])) head = head.replace(/([ァ-ヺー一-鿿])[\d.\-]+$/, "$1"); // 「マグミット330錠」→「マグミット錠」（量の数字は出さない）
      const kana = count(head, /[ァ-ヺ]/g), kanji = count(head, /[一-鿿]/g), latin = count(head, /[A-Za-z]/g), hira = count(head, /[ぁ-ん]/g);
      if (LOOKS.test(head) || head.includes("の") || USAGE.test(head) || (head.includes("色") && m[2] !== "ワセリン") || (kana < 2 && latin < 2 && kanji < (/^[散丸飲湯]/.test(m[2]) ? 2 : 3) && m[2] !== "ワセリン") || hira > 3 || hira > head.length / 3) continue;
      const rest = s.slice(NAME.lastIndex);
      if (TALK.test(rest) || TALK2.test(rest)) continue;
      return { name: head + m[2], head, strong: /^ ?(?:分包)?[A-Z]{0,2} ?(?:\d|「|\(|%|$)/.test(rest), broken: isBroken(head) || (/^[ァ-ヺー]{1,2}$/.test(head) && m[2] !== "末") || (/^[A-Z]{1,2}$/.test(head) && ORAL.test(m[2])) }; // カタカナ2文字までの「ナン錠」（国の薬のリストで、そんなに短いのは「キナ末」「ブシ末」だけ）と、英字2文字までの「BM細粒」も、読みまちがい。リストにある「KM散」などは、リストのほうで助ける
    }
    // 形の言葉がない名前: カタカナが4文字から続いて、頭に番号があるか（「1. エパデールS900」）、すぐ後ろに量の単位があるもの（「プロペト 100g」）
    const no = s.match(/^(?:No)?[\[(【]?\d{1,2}[.)\]】、] ?([ァ-ヺー]{4,}[A-Z]{0,3})(?=\d|「|\(| |$)/);
    m = no || s.match(/^(?:\d{1,2} )?([ァ-ヺー]{4,}[A-Z]{0,3}) ?\d+(?:\.\d+)? ?(?:mg|g|%|μg|mcg|mL)(?![ぁ-ん])/i);
    return m && !LOOKS.test(m[1]) ? { name: m[1], head: m[1], strong: !!no, broken: false } : null;
  }
  // 名前の形が分からない行（サイトの薬には当たっている）から、名前らしい所だけを取る
  function headOf(text) {
    const s = tidy(text).replace(/^(?:No)?[\d\s.・\-]*[\]】).]\s*/i, "").replace(/^[^ァ-ヺ一-鿿A-Za-zぁ-ん]+/, "");
    // とちゅうで切れた、形の言葉をおぎなう（「クラリスドライシ」→「クラリスドライシロップ」）
    return (s.split(/[\d%「」()（）\[\]【】:、。 ]/)[0] || s).slice(0, 24).replace(/ドラ(?:イ(?:シ(?:ロッ?)?)?)?$/, "ドライシロップ").replace(/([細顆微])$/, "$1粒");
  }

  // ---- つづりを直す ----
  // heads: 国の薬のリスト（ocr/yakka_names.js）の名前（形の言葉をのぞいた所）。読めた名前が、にごり点・小さい字・のばす音だけちがうときに、リストの字にそろえる（「タケブロン」→「タケプロン」）。
  // 頭の1文字だけが欠けた名前（「キソニン錠」→「ロキソニン錠」。紙の線や印にかくれて、よく起きる）も、当てはまる名前が1つだけなら、そろえる。リストは飲み薬だけなので、飲み薬の形のときだけ。
  // 8文字からの長い名前は、1文字ちがいで、当てはまる名前が1つだけのときも、そろえる（「デストロメトルファン…」→「デキストロメトルファン…」）。
  // ほかは直さない（ちがう薬の名前に変えてしまわないため）。返すもの: 直した名前（直すものがなければ null）
  const ORAL = /^(?:小児用|幼児用|配合)*(?:OD錠|口腔内崩壊錠|チュアブル錠|分散錠|錠|カプセル|細粒|顆粒|散|DS|ドライシロップ|シロップ)/;
  function createSpeller(heads, key) {
    const known = new Set(heads), byKey = new Map(), cut = new Map(), memo = new Map(), put = (m, k, h) => m.set(k, m.has(k) && m.get(k) !== h ? null : h);
    for (const h of heads) { const k = key(h); put(byKey, k, h); if (k.length > 4) put(cut, k.slice(1), h); }
    const look = (head, form) => {
      if (known.has(head)) return head;
      const k = key(head);
      if (byKey.has(k)) return byKey.get(k);
      if (ORAL.test(form) && cut.get(k)) return cut.get(k);
      if (k.length < 8) return null;
      let hit = null;
      for (const [q, h] of byKey) if (Math.abs(q.length - k.length) <= 1 && far(q, k) === 1) { if (hit || !h) return null; hit = h; }
      return hit;
    };
    // head: 形の言葉をのぞいた所、name: 形の言葉まで入った名前（なくてもよい）
    return (head, name) => { const form = (name || "").slice(head.length), q = head + "/" + form; if (!memo.has(q)) memo.set(q, look(head, form)); return memo.get(q); };
  }

  // ---- 一覧 ----
  // match: ocr_match.js の createOcrMatch。1つの紙を読む間、同じ文字を何度も調べないように、答えを覚えておく
  // speller: つづりを直すしくみ（なくてもよい）
  function createNamePicker(match, speller) {
    const memo = new Map();
    const stuck = new Set(); // 「読めない名前」と出した行。読み直しで名前の形をしなくなっても、出したままにする（出て消えると、薬がへったように見えるため）
    let stay = new Set(); // 読み終わりのときに出した行のしるし。あとから同じ薬の別の行が読めても、出してある行を使い続ける（押そうとした行が、入れかわらないように）
    const info = (text) => {
      let r = memo.get(text);
      if (!r) {
        const t = tidy(text), f = match.find(text);
        r = { n: nameIn(text), second: SECOND.test(t), soft: SOFT.test(t), dose: DOSE.test(t) && !NOTDOSE.test(t), sub: /[替代]\)|変更前/.test(t), hits: [...f.sure, ...f.maybe].map((h) => h.i), prep: f.preparing, kana: count(t, /[ァ-ヺ]/g), hira: t.length ? count(t, /[ぁ-ん]/g) / t.length : 0 };
        if (memo.size > 2000) memo.clear();
        memo.set(text, r);
      }
      return r;
    };
    // サイトの薬に当たった名前の、つづりを直す: サイトのデータの字にそろえる。国の薬のリストの字にそろえても同じ薬に当たるなら、そちらも（「セフジトレンヒボキシル」→「セフジトレンピボキシル」）
    const clean = (name, hits) => {
      const s = match.spell(name, hits), n = speller && nameIn(s), h = n && speller(n.head, n.name), t = h && h !== n.head ? h + n.name.slice(n.head.length) : s;
      return t !== s && hits.every((i) => info(t).hits.includes(i)) ? t : s;
    };
    // lines: [{ text, score, box, cut }]（読めていない行は null）、below: 行ごとの「すぐ下の行」の番号、again: { 行の番号: 横にのばして読み直した文字 }、early: まだ読んでいるとちゅう
    // 返すもの: 紙の上から順に [{ id（行のしるし。読み進んでも変わらない）, name（読み取った名前。行が分からない薬は空）, hits（サイトの薬の番号。空なら、見つからなかった薬）, prep（準備中の薬の名前）, bad（薬の名前の行だが、字がくずれて読めない。name は空） }]
    function pick(o) {
      const found = o.found, cs = Math.cos(o.skew || 0), sn = Math.sin(o.skew || 0), below = o.below || [], again = o.again || {};
      const sure = new Set(found.sure.map((h) => h.i)), ok = new Set([...sure, ...found.maybe.map((h) => h.i)]), preps = new Set(found.preparing);
      const own = (r) => r.hits.filter((i) => ok.has(i)), ownPrep = (r) => r.prep.filter((p) => preps.has(p));
      const G = o.lines.map((l, k) => {
        if (!l) return null;
        const b = l.box, u = b.cx * cs + b.cy * sn, v = b.cy * cs - b.cx * sn;
        let text = l.text, r = info(text);
        if (again[k] && !own(r).length) { const r2 = info(again[k]); if (own(r2).length || (!r.n && r2.n)) { text = again[k]; r = r2; } }
        return { k, text, r, cut: !!l.cut, score: l.score === undefined ? 1 : l.score, u0: u - b.w / 2, u1: u + b.w / 2, v, h: b.h, hits: own(r), prep: ownPrep(r) };
      });
      const L = G.filter(Boolean), used = new Set();
      // 「一般名：セフジトレン」の右どなりの箱（「ピボキシル細粒」）も、別の呼び名の続き
      for (const x of L) x.second = x.r.second || L.some((q) => q !== x && q.r.second && Math.abs(q.v - x.v) <= 0.6 * x.h && q.u1 <= x.u0 + 2 * x.h);
      let rows = [];
      const skip = new Set(); // 見つかった薬のうち、1つの行にしないもの（もう出した薬の別の呼び名、つなぐと錠剤だと分かったもの）
      const add = (x, name, hits, prep, strong, n) => {
        let broken = !!(n && n.broken);
        if (n && speller && !hits.length && !prep.length) { const h = speller(n.head, n.name); if (h) { name = h + n.name.slice(n.head.length); broken = false; } }
        rows.push({ id: String(x.k), name, hits: hits.slice(), prep: prep.slice(), v: x.v, u0: x.u0, u1: x.u1, h: x.h, score: x.score, strong, broken });
      };
      // 1. 2行に分かれた名前（「デキストロメトルファン臭化水素酸」＋「塩錠15mg」）
      for (const a of L) {
        if (a.r.n || a.second || a.cut || a.r.kana < 3 || a.r.hira > 0.25 || NOTNAME.test(a.text)) continue;
        const b = below[a.k] >= 0 ? G[below[a.k]] : null;
        if (!b || b.second || used.has(b.k)) continue;
        const j = info(a.text + b.text), solid = !!j.n && SOLID.test(j.n.name);
        let hits = own(j);
        const span = j.n && (!b.r.n || (j.n.name !== b.r.n.name && j.n.name.endsWith(b.r.n.name)));
        if (a.hits.length ? !(j.n && !b.r.n && !b.hits.length && b.r.hira < 0.25) : !(span || (hits.length && !b.hits.length))) continue;
        if (!hits.length) { if (solid) a.hits.forEach((i) => skip.add(i)); else hits = a.hits; } // つなぐと「…錠」だった: 粉薬とは照合しない
        used.add(a.k); used.add(b.k);
        add(a, j.n ? j.n.name : headOf(a.text + b.text), hits, ownPrep(j), !!(j.n && j.n.strong), j.n);
      }
      // 2. 1行の名前。サイトの薬に当たった行か、名前の形をした行
      const second = [];
      for (const x of L) {
        if (used.has(x.k)) continue;
        const has = x.hits.length || x.prep.length;
        if (!x.r.n && !has) continue;
        if (x.second || x.r.soft) { second.push(x); continue; }
        if (!has && x.score < 0.5) continue;
        add(x, x.r.n ? x.r.n.name : headOf(x.text), x.hits, x.prep, !!(x.r.n && x.r.n.strong), x.r.n);
      }
      // 弱い形（後ろに数字も「 もない）の行は、名前の列にそろっていて、字の大きさも近いときだけ、名前と見る（薬の写真の中の小さい字を、数えない）
      const inCol = (x, list) => list.some((e) => e !== x && (e.hits.length || e.strong) && x.h >= 0.6 * e.h && Math.abs(x.u0 - e.u0) <= 1.5 * e.h + Math.min(e.h, 0.05 * Math.abs(x.v - e.v)));
      const sound = (list) => list.filter((x) => x.hits.length || x.prep.length || x.strong || inCol(x, list));
      rows = sound(rows);
      // 3. 別の呼び名の行（一般名・【般】・替など）: くっついている薬（すぐ上。なければ、すぐ下）のこと。その薬がサイトの薬に当たっていなければ、その答えにする
      //    （「モンテル外細粒」のすぐ下の「一般名：モンテルカスト細粒」）。ちがう薬の説明を開かせないための歯止め:
      //    くっついていない行・粉でない形（錠・テープなど）の薬とは、結びつけない（そのときは、読めた名前のまま、1つの行にする）
      for (const s of second.sort((a, b) => a.v - b.v)) {
        const hits = s.hits.filter((i) => !rows.some((e) => e.hits.includes(i))), prep = s.prep.filter((q) => !rows.some((e) => e.prep.includes(q))), some = hits.length + prep.length > 0;
        let p = null, pd = 99;
        for (const e of rows) {
          const d = (s.v - e.v) / Math.max(s.h, e.h);
          if (Math.abs(d) <= 2 && (Math.abs(e.u0 - s.u0) <= 4 * s.h || (s.u0 < e.u1 && s.u1 > e.u0)) && (d > 0 ? d : 0.5 - d) < pd) { p = e; pd = d > 0 ? d : 0.5 - d; }
        }
        const name = s.r.n ? s.r.n.name : headOf(s.text), has = p && p.hits.length + p.prep.length > 0;
        if (!p && o.early) continue; // まだ読んでいるとちゅう: もとの薬の行を、これから読むかもしれない。いちど出て消えないよう、待つ
        if (p && (has || s.r.sub)) { for (const i of hits) skip.add(i); continue; } // もう照合できた薬の、別の呼び名
        if (p && some && !SOLID.test(p.name)) { p.hits = hits; p.prep = prep; if (stay.has(String(s.k)) && !stay.has(p.id)) p.id = String(s.k); } // もとの行をあとから読めたときは、出してある行の名前だけを変える
        else if (some || (!p && s.r.soft && s.r.n && s.r.n.strong)) { add(s, name, hits, prep, true, s.r.n); continue; }
        if (p && p.broken && s.r.n && !s.r.n.broken) { p.name = name; p.broken = false; } // もとの行が読みにくいときは、読めているほうの名前を出す
      }
      // 1つの行に、薬が2つ見つかったとき: 読めた名前と合わないほうは、分ける
      for (const x of rows.slice()) if (x.hits.length > 1) {
        const mine = info(x.name).hits, a = x.hits.filter((i) => mine.includes(i));
        if (a.length && a.length < x.hits.length) { for (const i of x.hits) if (!a.includes(i)) rows.push(Object.assign({}, x, { id: x.id + "-" + i, name: "", hits: [i], prep: [] })); x.hits = a; }
      }
      const bad = rows.filter((x) => x.broken && x.strong && !x.hits.length && !x.prep.length);
      rows = rows.filter((x) => !x.broken || x.hits.length || x.prep.length);
      // 4. 同じ薬が2回出たら、1つにする（写真の中の字、注意の欄など）。残すのは、形まで読めた行 → はっきり読めた行
      const kept = (x) => (stay.has(x.id) ? 1 : 0);
      const good = (a, b) => kept(b) - kept(a) || (b.strong ? 1 : 0) - (a.strong ? 1 : 0) || b.score - a.score || a.v - b.v;
      for (const i of ok) {
        const same = rows.filter((x) => x.hits.includes(i)).sort(good);
        for (const x of same.slice(1)) { x.hits = x.hits.filter((j) => j !== i); if (!x.hits.length && !x.prep.length) x.drop = true; }
      }
      rows = rows.filter((x) => !x.drop);
      const key = new Map(rows.map((x) => [x, match.key(x.name)]));
      //   同じ列の行は、名前が同じときだけ1つにする（「リンデロン-V軟膏」と「リンデロン-VG軟膏」は、別の薬）。ちがう列（注意の欄など）の行は、少しちがっても同じ薬と見る
      const sameCol = (x, e) => Math.abs(x.u0 - e.u0) <= 2.5 * e.h + 0.05 * Math.abs(x.v - e.v);
      const alike = (x, e) => { const a = key.get(x), b = key.get(e), n = Math.min(a.length, b.length); return a === b || (!sameCol(x, e) && ((n >= (x.strong ? 5 : 4) && (a.includes(b) || b.includes(a))) || far(a, b) <= (n >= 8 ? 2 : n >= 6 ? 1 : 0))); };
      const rank = (x) => (x.hits.length || x.prep.length ? 2 : 0) + (x.strong ? 1 : 0);
      let keep = [];
      for (const x of rows.slice().sort((a, b) => rank(b) - rank(a) || kept(b) - kept(a) || a.u0 - b.u0 || a.v - b.v)) if (x.hits.length || x.prep.length || !keep.some((e) => alike(x, e))) keep.push(x);
      keep = sound(keep); // くり返しの行（写真の中の字など）を消したあとで、もう一度見る
      // 5. 見つかったのに、行が分からない薬（読み直しでだけ読めた、など）は、名前なしで足す。まだ読んでいるとちゅうは、待つ（すぐあとに、その薬の行が読めることが多い）
      const got = new Set(keep.flatMap((x) => x.hits));
      if (!o.early) for (const i of ok) if (!got.has(i) && !skip.has(i)) keep.push({ id: "d" + i, name: "", hits: [i], prep: [], v: 1e9, u0: 0 });
      // 6. 名前の列にあるのに、字がくずれて読めない行は、「読めない名前」として、その場所に出す（だまって消すと、その薬が無いように見えるため。2026-12-28 に見本 76枚で、この行は 11行、どれも本物の薬の名前の行だった）
      if (!o.early) {
        const col = keep.slice(), shown = new Set(col.map((x) => x.id)), under = new Set(); // under: 出した行の、すぐ下の行（名前の続き）
        for (const x of col) { let k = +x.id; for (let n = 0; n < 2 && k >= 0; n++) { k = below[k] === undefined ? -1 : below[k]; if (k >= 0) under.add(k); } }
        for (const x of bad) if (inCol(x, col)) stuck.add(x.id);
        for (const x of L) if (x.r.dose && !x.r.n && !x.hits.length && !x.prep.length && !used.has(x.k) && !under.has(x.k) && !x.second && x.score >= 0.5 && inCol(Object.assign({ strong: true }, x), col)) stuck.add(String(x.k));
        for (const id of stuck) { const x = G[id]; if (!shown.has(id) && x && !used.has(x.k) && !x.second && !x.r.soft && !x.hits.length && !x.prep.length && !(x.r.n && !x.r.n.broken)) keep.push({ id, name: "", hits: [], prep: [], v: x.v, u0: x.u0, bad: true }); }
      }
      if (!o.early && !stay.size) stay = new Set(keep.map((x) => x.id));
      return keep.sort((a, b) => a.v - b.v || a.u0 - b.u0).map((x) => Object.assign({ id: x.id, name: x.hits.some((i) => sure.has(i)) ? clean(x.name, x.hits) : x.name, hits: x.hits, prep: x.prep }, x.bad ? { bad: true } : null));
    }
    return { pick, info };
  }
  // 2つの名前の、ちがう字の数
  function far(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    let p = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), p[j] + 1, c[j - 1] + 1); p = c; }
    return p[b.length];
  }
  // 貼りつけた文字（写真ではない）から、一覧を作る。行の場所は、上から順にならんでいることにする
  function fromText(match, text, found) {
    const lines = String(text).split(/\n+/).map((t, i) => ({ text: t, score: 1, box: { cx: 5 * t.length, cy: 15 * i, w: 10 * t.length, h: 10, angle: 0 } }));
    return createNamePicker(match).pick({ lines, below: lines.map((_, i) => (i + 1 < lines.length ? i + 1 : -1)), skew: 0, found }).filter((n) => !n.bad);
  }

  const api = { tidy, nameIn, createSpeller, createNamePicker, fromText, isPowder: (name) => POWDER.test(name) && !/錠/.test(name) };
  if (typeof module !== "undefined") module.exports = api; else root.ocrNames = api;
})(typeof self !== "undefined" ? self : this);
