// チャットで聞く（見本）の、文を読むしくみ（2026-12-18）
// AI は使わない。入れた文の中に、決めた言葉（chat_words.js）と、サイトのデータ（data.js）の名前が入っているかを見て、出す答えの種類を決める。
// ここは「どの答えを出すか」だけを返す。画面に出すのは try_chat.html。同じしくみを tools/chat_test.cjs で、言い方の一覧に通して確かめる。
// 入れた文は、どこにも送らない。
function createChatBrain(D, W) {
  const { DRUGS, PREPARING, FACTS, KINDS, DISEASES } = D;

  // ---- 文字をそろえる ----
  // かな → カタカナ、全角半角、英字は大文字、DS → ドライシロップ、小さい字 → 大きい字、のばす音・空白・記号は取る
  const SMALL = "ァィゥェォッャュョヮ", LARGE = "アイウエオツヤユヨワ";
  const toKata = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
  // よく使う漢字は、読みにそろえる（「のまない」「くすり」「くちをあけない」と、ひらがなで打っても当たるように）
  const KANJI_KANA = [["飲", "の"], ["混", "ま"], ["溶", "と"], ["開", "あ"], ["薬", "くすり"], ["口", "くち"]];
  function soft(v) {
    let s = String(v).normalize("NFKC");
    for (const [k, r] of KANJI_KANA) s = s.split(k).join(r);
    return toKata(s).toUpperCase().replace(/DS/g, "ドライシロップ")
      .replace(/[ァィゥェォッャュョヮ]/g, (c) => LARGE[SMALL.indexOf(c)])
      .replace(/龍/g, "竜").replace(/才/g, "歳");
  }
  const norm = (v) => soft(v).replace(/[\s　ー―‐\-~〜、。，．,.!?！？「」『』()（）\[\]・:：;；"'”’…]/g, "");
  // のばす音（ー）を残した形。「スープ」が「スプーン」に当たらないよう、のばす音のある食べ物を確かめるのに使う
  const normKeep = (v) => soft(v).replace(/[\s　―‐\-~〜、。，．,.!?！？「」『』()（）\[\]・:：;；"'”’…]/g, "");
  // 1文字の言葉は、漢字のときだけ使う（かな1文字は、ほかの言葉に当たりすぎる）
  const usable = (w) => w.length >= 2 || /^[一-龠]$/.test(w);
  const words = (list) => [...new Set((list || []).map(norm).filter(usable))];
  const hasAny = (t, list) => list.some((w) => t.includes(w));

  const L = {};
  for (const k of ["urgent", "pro", "afterCtx", "afterSym", "combo", "nonpowder", "zayaku", "megusuri", "store", "color", "taste", "mixq", "howto", "sos", "hello", "thanks", "praise", "about", "kampo", "diseaseUnknown"]) L[k] = words(W[k]);
  // 2つの言葉がそろったら急ぐこと（例: 「まちがえて」＋「2回」）
  const UP = (W.urgentPairs || []).map((p) => ({ a: words(p.a), b: words(p.b), c: p.c ? words(p.c) : null }));
  // 言葉の一覧だけでは拾えない言い方を、体の所 ＋ 様子、量 ＋ 飲ませた、だれかの薬 ＋ 飲んだ、の組み合わせで見る（Codex と確かめた漏れから。2026-12-19）
  // 文字は norm でそろえた後の形（かな → カタカナ、小さい字 → 大きい字、のばす音なし、飲 → ノ、薬 → クスリ、口 → クチ）
  // 「飲ませたい」「飲ませたら」「飲ませたことがある」「飲ませたがらない」は、飲ませた後の話ではないので入れない
  const NOT_DONE = "(?!ガラ|ガツ|イ|ク|ラ(?!シイ)|リ|コト(?:ガ|ハ|モ)?(?:アル|ナイ|アリ))";
  const GAVE = "(?:(?:ノマセタ|アゲタ|与エタ|アタエタ)" + NOT_DONE + "|ノマセチヤ|ノマセテシマ|ノマセテタ|ノマセマシタ|アゲチヤ|アゲテシマ|アゲテタ|アゲマシタ|与エマシタ|アタエマシタ)";
  const TOOK = "(?:ノンダ" + NOT_DONE + "|ノンジヤ|ノンデシマ|ノンデタ|ノンデル|ノンデイル|ノミマシタ|(?:食ベ|タベ)(?:タ" + NOT_DONE + "|チヤ|テタ|テシマ|マシタ)|(?:ナメ|舐メ)(?:タ" + NOT_DONE + "|チヤ|テタ|テシマ|マシタ)|カジツ|ノミホシ|ノミ干シ)";
  const DID = "(?:" + GAVE + "|" + TOOK + ")";
  const PERSON = "(?:オ?兄チヤン|オ?姉チヤン|オ?ニイチヤン|オ?ネエチヤン|兄|姉|妹|弟|上ノ子|下ノ子|ヨソノ子|別ノ子|他ノ子|ホカノ子|友達|トモダチ|双子|パパ|ママ|父|母|ジイジ|バアバ|オ?ジイチヤン|オ?バアチヤン|祖父|祖母|大人|オトナ|ペツト|犬|猫|私|ワタシ|自分|夫|旦那|妻|他人|隣ノ子|トナリノ子|近所ノ子|イトコ|従兄弟)";
  // 「息がめっちゃ浅い」のように、間に入る強めの言葉
  const DEG = "(?:メツチヤ|メチヤ|スゴク|スゴイ|スゲエ?|カナリ|チヨツト|ナンカ|トテモ|ウマク|上手ク|ゼンゼン|全然|マツタク|全ク|急ニ|キユウニ|ダンダン|ドンドン|少シ|スコシ|吸ウノガ|スウノガ|スルノガ){0,2}";
  const URGENT_RULES = [
    // 息（「深呼吸して」「呼吸が落ち着いてる」「息を止めて」「息子」は入らない）
    new RegExp("(?:息|イキ|呼吸|コキユウ)(?:ガ|ヲ|モ|ハ)?" + DEG + "(?:シテナ|シテヘ|シトラ|シテイナ|セエヘン|シヨラン|デキ(?:ナ|ン|ヘン|テナ|テヘン|テイナ|ズ|マセ|ニク|ヅラ)|吸エ|スエ|苦|クルシ|荒|アラ|早|速|ハヤ|浅|アサ|弱|ヨワ|乱レ|ミダレ|シヅラ|シズラ|シニク|止マ|トマ|途切|トギレ|ゼゼ|ゼイゼイ|ヒユヒユ|変|ヘン|オカシ)"),
    /(?:ノド|喉)ガ?(?:フサガ|塞ガ|ツマツ|詰マツ)/,
    /(?:ノド|喉).{0,4}(?:パンパン|膨レ|フクレ|腫|ハレ(?:[タテ]|アガ))/,
    // じんましん・発疹が、全身に広がる
    /(?:ジンマシン|蕁麻疹|発疹|ブツブツ|湿疹).{0,3}(?:全身|ゼンシン|体中|カラダジユウ)/,
    // 呼びかけに応じない
    /(?:呼ビカケ|ヨビカケ|声カケ|コエカケ)ニ.{0,4}(?:応ジ|オウジ|答エ|コタエ|反応シ|ハンノウシ)(?:ナ|マセン|ン|ヘン)/,
    /無反応|ムハンノウ/,
    // 顔・唇・爪・口のまわりの色（「顔が白い粉まみれ」「爪が白いのは絵の具」は入らない）
    new RegExp("(?:顔|カオ|唇|クチビル|爪|ツメ|クチ元|クチモト|クチノマワリ|クチノ周リ)(?:色|イロ|ノ色|ノイロ)?(?:ガ|モ|ハ)?" + DEG + "(?:真ツ|マツ)?(?:青|アオ|サオ|紫|ムラサキ|白|シロ|土色|土気|ツチイロ)(?!.{0,4}(?:粉|コナ|絵|エノグ|ダラケ|マミレ|ノハ|ペン|クレヨン))"),
    /(?:顔色|カオイロ|(?:顔|カオ|唇|クチビル)ノ?(?:色|イロ)).{0,5}(?:悪|ワル|オカシ|変|ヘン|ナイ|ナク)/,
    // ひどい腫れ
    /(?:顔|カオ|目(?!ノ前)|マブタ|唇|クチビル|舌|クチ元|クチモト|クチノマワリ|クチノ周リ).{0,10}(?:腫|ハレ(?:[タテル]|アガ)|パンパン(?!ト)|ムクン|ムクミ|膨ラ|フクラ|膨レ|フクレ)/,
    /(?:スゴ|ヒド|ドンドン|キユウニ|急ニ|倍).{0,5}(?:腫|ハレ[タテ])/,
    // 呼んでも起きない・返事がない・意識がない（「声かけても返事はするよ」は入らない）
    /(?:呼ンデ|ヨンデ|呼ンダノニ|声ヲ?カケテ|コエヲ?カケテ|起コシテ|オコシテ|ユスツテ|揺スツテ|タタイテ|叩イテ)モ?.{0,6}(?:起キナ|起キン|起キヘン|オキナ|オキン|オキヘン|返事(?:ガ|ヲ|モ|ハ)?(?:ナ|シナ|セン|セエヘン)|ヘンジ(?:ガ|ヲ|モ|ハ)?(?:ナ|シナ|セン)|反応(?:ガ|モ|ハ)?(?:ナ|シナ|セン|ゼロ)|ハンノウ(?:ガ|モ|ハ)?(?:ナ|シナ|ゼロ)|目ヲ(?:アケナ|覚マサ|サマサ)|メヲ(?:アケナ|サマサ)|動カナ|ウゴカナ|ビクトモ)/,
    /(?:意識|イシキ)(?:ガ|ヲ|モ|ハ)?(?:飛|トン|失|ウシナ|ナイ|ナク|ナシ|アリマセン|戻ラ|モドラ|戻リマセン|モドリマセン|モウロウ|朦朧|オカシ|遠|ハツキリシナ|ボンヤリ|ナサソウ)/,
    // 手足や唇が冷たい（「ゼリーが冷たくなった」は入らない）
    /(?:手足|手|足|体|カラダ|唇|クチビル|顔|カオ)(?:ガ|モ|ハ)?.{0,3}(?:冷タ|ツメタ|冷エキ|ヒエキ)/,
    /(?:全身|ゼンシン|体中|カラダジユウ)(?:ガ|ニ|モ)?.{0,3}(?:真ツ赤|マツカ|赤ク|アカク|ブツブツ|発疹|ジンマシン|蕁麻疹|湿疹)/,
    /(?:反応|ハンノウ)(?:ガ|モ|ハ)?(?:ゼロ|ナイ|ナク|ナシ|シナ|セン)/,
    /ダラントシ|力ガ入ラ|チカラガハイラ/,
    // ほかの人の薬・動物の薬を飲んだ（「お兄ちゃんのときは飲んだ」は入らない: 「の」のすぐ後に、薬・錠剤・「を」などがあるときだけ）
    new RegExp("(?:" + PERSON + "ノ|(?:犬|猫|動物|ペツト|大人|オトナ)用ノ?)オ?(?:粉)?(?:クスリ|錠剤|ジヨウザイ|シロツプ|カプセル|ヲ|ヤツ).{0,8}" + DID),
  ];
  // 返事がない（薬局や電話の返事の話は入らない）
  const NO_REPLY = /(?:返事|ヘンジ)(?:ガ|ヲ|モ)?(?:ナイ|ナク|シナイ|シナク|セン|ナシ)/, NOT_CHILD = /薬局|クスリ局|電話|病院|メール|ライン|LINE/;
  // 量の話。水・お茶・おやつ・ごほうびの量のときは入らない（下の isUrgent で見る）
  const AMOUNT_RULES = [
    new RegExp("(?:[2-9]回分|[二三四五]回分|[2-9]カイブン|ニカイブン|サンカイブン|\\d倍|倍量|倍|多ク|多メニ|オオク|オオメニ|二重[ニデ]?|ニジユウ[ニデ]|ダブツテ)(?!ノ(?:水|ミズ|オ茶|時間|ジカン)|時間|ジカン).{0,12}(?:" + GAVE + "|ノンダ" + NOT_DONE + "|ノンジヤ|ノンデシマ|ノンデタ|ノンデル|ノンデイル|ノミマシタ)"),
    new RegExp("(?:[2-9]|[二三四五六七八九十]|何|数)(?:袋|フクロ|包|本|瓶|ビン).{0,4}" + DID),
    new RegExp("(?:モウ[1一](?:回|度)|私モ|ワタシモ|パパモ|ママモ|夫モ|旦那モ|[2二]度|[1一]回ズツ|ソレゾレ).{0,3}" + GAVE),
    new RegExp("(?:ヒト瓶|[1一]瓶|瓶ゴト|ビンゴト|丸ゴト|マルゴト).{0,6}" + DID),
  ];
  const OTHER_THING = /水|ミズ|茶|ジユス|牛乳|ミルク|オヤツ|菓子|オカシ|シル|ゴホウビ|褒美|バナナ|ゴハン|飯|時間|ジカン|オモチヤ/, MEDICINE = /クスリ|粉|包|錠|シロツプ/;
  // 「けいれんはないです」「発疹が出てない」のように、ないと言っている所は、先に抜く
  const NO_SYMPTOM = /(?:ケイレン|ケイレ|痙攣|ヒキツケ|発疹|ジンマシン|蕁麻疹|ブツブツ|嘔吐|下痢|熱)(?:モ|ハ|ガ|トカ)?(?:ナク|ナイ(?![カノ])|ナシ|ナカツタ|アリマセン|出テイ?ナイ|デテイ?ナイ)/g;
  // 「袋が倒れた」「箱が倒れた」は、子どもが倒れた話ではない
  const NOT_FALL = /(?:袋|フクロ|コツプ|クスリ|瓶|ビン|イス|椅子|カツプ|箱|ハコ|ボトル|容器)(?:ガ|ヲ|モ)?(?:倒|タオ)レ/g;
  const OWN_MEDICINE = new RegExp("(" + PERSON + ")ノオ?クスリ[ハヲ]?\\1ガ.*");
  // ctx: { hasDrug: 文に薬の名前がある, hasFood: 文に食べ物の言葉がある }
  function isUrgent(text, ctx) {
    const t = text.replace(NO_SYMPTOM, "").replace(NOT_FALL, "").replace(OWN_MEDICINE, "");
    if (hasAny(t, L.urgent) || URGENT_RULES.some((r) => r.test(t))) return true;
    if (NO_REPLY.test(t) && !NOT_CHILD.test(t)) return true;
    // 量・まちがいの話は、薬のことだと分かるときだけ（「水を多めに飲んだ」「おやつを2袋食べた」は入らない）
    const asMethod = /[ニデ](?:溶|トカ|トイ|マゼ|入レ|イレ|包|ツツ|クル)|(?:水|ミズ|ゼリ|ジユス|プリン|アイス|ヨグルト|牛乳|茶|ミルク)デ/.test(t);
    const otherThing = ((ctx && ctx.hasFood) || OTHER_THING.test(t)) && !asMethod && !MEDICINE.test(t) && !(ctx && ctx.hasDrug);
    if (otherThing) return false;
    return UP.some((p) => hasAny(t, p.a) && hasAny(t, p.b) && (!p.c || hasAny(t, p.c))) || AMOUNT_RULES.some((r) => r.test(t));
  }
  // うれしい報告と一緒にあれば、体の話かもしれない言葉（「よかったです！」と返さない）
  const BODY = words(W.bodyWords);
  // 「別の薬だよ」のように、話していた薬を取り消す言葉
  const RESET = words(W.reset);
  // 食べ物の言葉が中に入っているが、食べ物ではない言葉（アンパンマン の「パン」など）。食べ物を探す前に抜く
  const NOT_FOOD = words(W.notFood);
  // 「飲めた」の報告に、こういう言葉が一緒にあれば、まだ困っている話として読む
  const NEG = words(W.praiseNot);
  const KIND_WORDS = Object.entries(W.kinds || {}).filter(([k]) => KINDS[k]).map(([k, list]) => [k, words(list)]);

  // ---- 薬の名前 ----
  // 薬袋の名前から、形の言葉を取った「呼び名」（例: クラリスドライシロップ → クラリス）でも当てる
  const FORMS = ["小児用", "乳幼児用", "ドライシロップ", "配合内用剤", "配合散", "散剤", "細粒", "顆粒", "微粒N", "エキス散", "散", "漢方"].map(norm);
  const stem = (name) => FORMS.reduce((s, f) => s.split(f).join(""), norm(name));
  function keysOf(d) {
    const n = norm(d.name);
    // 呼び名のうしろの英字（メイアクトMS、ビオフェルミンR など）を取った名前でも当てる（3文字以上のこるときだけ）
    const bare = stem(d.name).replace(/[A-Z]+$/, "");
    const own = [n, n.split(norm("漢方")).join(""), stem(d.name), bare.length >= 3 ? bare : "", d.yomi && norm(d.yomi), ...(d.also || []).map(norm)].filter(Boolean);
    return { own: [...new Set(own)].filter((k) => k.length >= 2), gen: d.generic && norm(d.generic).length >= 3 ? [norm(d.generic)] : [] };
  }
  const DRUG_KEYS = DRUGS.map(keysOf);
  const PREP_KEYS = PREPARING.map((p) => { const k = keysOf(p); return [...k.own, ...k.gen].filter((x) => x.length >= 3); });

  // 文の中の薬を、ぜんぶ探す。長く当たった名前から取り、重なる短い名前は捨てる
  // 返すもの: groups（文の中の場所ごと。同じ場所に当たった薬は「どれですか」の候補）と、薬の名前を抜いた残りの文
  function findDrugs(t) {
    const found = [];
    DRUGS.forEach((d, i) => {
      const best = (keys) => keys.filter((x) => t.includes(x)).sort((a, b) => b.length - a.length)[0] || "";
      const own = best(DRUG_KEYS[i].own), gen = best(DRUG_KEYS[i].gen);
      const key = gen.length > own.length ? gen : own;
      if (key) found.push({ i, key, viaGeneric: gen.length > own.length, pos: t.indexOf(key) });
    });
    found.sort((a, b) => b.key.length - a.key.length);
    const groups = [];
    for (const f of found) {
      const same = groups.find((g) => g.pos === f.pos && g.key === f.key);
      if (same) { same.hits.push(f); continue; }
      const overlap = groups.some((g) => f.pos < g.pos + g.key.length && g.pos < f.pos + f.key.length);
      if (!overlap) groups.push({ pos: f.pos, key: f.key, hits: [f] });
    }
    // 同じ呼び名で始まる薬も、候補に入れる（例: 「ビオフェルミン」→ ビオフェルミンR散）
    for (const g of groups) {
      DRUGS.forEach((d, i) => {
        if (!g.hits.some((h) => h.i === i) && DRUG_KEYS[i].own.some((x) => x.startsWith(g.key))) g.hits.push({ i, key: g.key, viaGeneric: false, pos: g.pos });
      });
    }
    let rest = t;
    for (const g of groups) rest = rest.split(g.key).join("\u0001");
    return { groups, rest };
  }

  // 打ちまちがい: 呼び名と1文字ちがい（入れかえ・抜け・あまり）の言葉が文にあれば、「○○ですか？」と聞く候補にする
  function lev1(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, miss = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++miss > 1) return false;
      if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
    }
    return miss + (a.length - i) + (b.length - j) <= 1;
  }
  // 文の中のひとかたまり（空白で切った言葉、カタカナの続き、ひらがなの続き）だけをくらべる。
  // 文のどこでもくらべると、「クリスマス」の中の「クリス」が「クラリス」に見えてしまうため
  function fuzzyDrugs(raw) {
    const s = String(raw).normalize("NFKC");
    const tokens = [...new Set([...s.split(/[\s　、。,.!?！？「」()（）・]+/), ...(s.match(/[ァ-ヴー]{3,}/g) || []), ...(s.match(/[ぁ-ゖー]{3,}/g) || [])].map(norm))].filter((w) => w.length >= 3 && w.length <= 10);
    const out = [];
    DRUGS.forEach((d, i) => {
      const keys = DRUG_KEYS[i].own.filter((k) => k.length >= 4 && k.length <= 9);
      if (keys.some((k) => tokens.some((w) => w !== k && w[0] === k[0] && lev1(w, k)))) out.push({ i, viaGeneric: false });
    });
    return out.slice(0, 4);
  }
  // 名前の出だしだけ入れたとき（例: 「クラリ」「ビオ」）
  function prefixDrugs(t) {
    if (t.length < 2 || t.length > 8) return [];
    return DRUGS.map((d, i) => ({ i, viaGeneric: false })).filter((h) => DRUG_KEYS[h.i].own.some((k) => k.startsWith(t))).slice(0, 8);
  }
  const PREP_SHORT = PREPARING.map((p) => keysOf(p).own.filter((x) => x.length === 2));
  const findPreparing = (t) => PREPARING.find((p, i) => PREP_KEYS[i].some((x) => t.includes(x)) || PREP_SHORT[i].includes(t));

  // ---- 食べ物 ----
  const foodsOf = (g) => (g ? (g.groups ? g.groups.flatMap((x) => x.foods) : g.foods) : []);
  function marksOf(name) {
    const f = FACTS[name], m = new Map();
    if (!f) return m;
    foodsOf(f.easy).forEach((x) => m.set(x, "easy"));
    foodsOf(f.good).forEach((x) => m.set(x, "good"));
    foodsOf(f.avoid).forEach((x) => m.set(x, "avoid"));
    return m;
  }
  const DATA_FOODS = [...new Set(Object.keys(FACTS).flatMap((k) => [...marksOf(k).keys()]))];
  // 言葉 → 当て先。長い言葉から先に取る
  const TERMS = [];
  const addTerm = (label, term) => { const n = norm(label); if (usable(n) && !TERMS.some((x) => x.n === n)) TERMS.push({ n, label, nk: normKeep(label), strict: label.includes("ー"), ...term }); };
  for (const [kind, list] of Object.entries(W.special || {})) list.forEach((w) => addTerm(w, { special: kind }));
  (W.foods || []).forEach((f) => f.w.forEach((w) => addTerm(w, { to: f.to || [], fam: f.fam ? norm(f.fam) : "" })));
  (W.foodsUnknown || []).forEach((w) => addTerm(w, { unknown: true }));
  DATA_FOODS.forEach((f) => addTerm(f, { to: [f], fam: "" }));
  TERMS.sort((a, b) => b.n.length - a.n.length);

  // 文の中の食べ物の言葉を、長いものから取る。取った所は消して、短い言葉が二重に当たらないようにする
  // runs: 入れた文の中の、カタカナのひと続き（薬の名前は抜いてある）。例: 「アイスコーヒー」の中の「アイス」は、アイスクリームではない
  // softText: 入れた文を、空白を残したままそろえた形。食べ物の言葉のすぐ前に漢字（卵スープ）、すぐ後に「寒天」「味」など（牛乳寒天、ヨーグルト味）が続くときは、別の食べ物として「資料にない」にする
  const AFTER_FOOD = /^(?:寒天|漬|味|風味|入リ|ノ実|パン|ケーキ|プリン|ゼリー|グミ|キヤンデイ|タブレツト|ドリンク|粥|ソース|クリーム|パウダー|餅|ラテ|オレ|テイー|シヤーベツト|飴)/;
  const BEFORE_OK = /^(?:今朝|今夜|今晩|今度|今回|次回|夕方|朝方|夜中|一応|一旦|一度|一回|一緒|結構|普通|基本|時々|毎食|食後|食前|朝食後|昼食後|夕食後|朝食|昼食|夕食|保育園|幼稚園|直前|直後|以外|少々|全然|是非|最悪|試|毎日|毎朝|毎晩|毎回|今日|昨日|明日|今|朝|昼|夜|晩|最近|普段|結局|全部|最初|最後|次|後|前|時|子|娘|息子|兄|姉|妹|弟|市販|無糖|加糖|少量|私|夫|妻|園|家|外|一番|絶対|多分|正直|本当|実際|以前|先|元|粉|散|細粒|顆粒|漢方|薬局|病院|先生|小児科|歳|月|分|包|回|日|大丈夫|可|不可)+$/;
  const DRUG_SOFT = DRUGS.map((d) => soft(d.name));
  function compoundOf(term, softText) {
    if (!softText || !term.label) return null;
    const sl = soft(term.label), i = softText.indexOf(sl);
    if (i < 0) return null;
    const before = (softText.slice(0, i).match(/[一-龠々]+$/) || [""])[0];
    const after = (softText.slice(i + sl.length).match(AFTER_FOOD) || [""])[0];
    const beforeIsFood = before && !BEFORE_OK.test(before) && !DRUG_SOFT.some((n) => n.includes(before)) && !/[歳月分包回日]$/.test(before);
    if (!beforeIsFood && !after) return null;
    return (beforeIsFood ? before : "") + sl + after;
  }
  function findFoods(text, keep, runs, softText) {
    let rest = text;
    const out = [];
    for (const term of TERMS) {
      const p = rest.indexOf(term.n);
      if (p < 0) continue;
      if (term.strict && keep && !keep.includes(term.nk)) continue;
      const run = (runs || []).find((r) => r.n.includes(term.n) && r.n.length - term.n.length >= 2 && rest.includes(r.n));
      if (run) {
        out.push({ term: { n: run.n, label: run.label, unknown: true }, pos: rest.indexOf(run.n) });
        rest = rest.split(run.n).join("\u0002");
        continue;
      }
      const compound = term.special || term.unknown ? null : compoundOf(term, softText);
      if (compound) {
        out.push({ term: { n: term.n, label: compound, unknown: true }, pos: p });
        rest = rest.split(term.n).join("\u0002");
        continue;
      }
      out.push({ term, pos: p });
      rest = rest.split(term.n).join("\u0002");
    }
    out.sort((a, b) => a.pos - b.pos);
    return { terms: out.map((x) => x.term), rest };
  }
  // その薬の資料にある食べ物へ当てる。なければ「資料にない」として、親の言葉のまま返す
  function resolveFoods(name, terms) {
    const marks = marksOf(name), rows = [], unknown = [];
    for (const term of terms.filter((x) => !x.special)) {
      let foods = (term.to || []).filter((f) => marks.has(f));
      if (foods.length === 0 && term.fam) foods = [...marks.keys()].filter((f) => norm(f).includes(term.fam));
      if (foods.length === 0) { if (!unknown.includes(term.label)) unknown.push(term.label); continue; }
      foods.forEach((f) => { if (!rows.some((r) => r.food === f)) rows.push({ food: f, mark: marks.get(f) }); });
    }
    return { rows, unknown };
  }

  // ---- 病気・薬の種類 ----
  const DISEASE_WORDS = [];
  (DISEASES || []).forEach((x) => {
    // data.js の言葉: 3文字以上か、漢字2文字（風邪、肺炎 など）は文の中からも拾う。もっと短い言葉は、それだけを入れたときに当てる
    x.words.map(norm).forEach((w) => DISEASE_WORDS.push({ w, name: x.name, inText: w.length >= 3 || /^[一-龠]{2}$/.test(w) }));
    words((W.diseaseAlias || {})[x.name]).forEach((w) => DISEASE_WORDS.push({ w, name: x.name, inText: true }));
  });
  function findDiseases(t) {
    let hits = DISEASE_WORDS.filter((x) => (x.inText && t.includes(x.w)) || t === x.w || (t.length >= 2 && x.w.startsWith(t)));
    // 長い言葉の中の短い言葉は捨てる（例: 「おなかの風邪」の中の「風邪」）
    hits = hits.filter((x) => !hits.some((y) => y.name !== x.name && y.w.length > x.w.length && y.w.includes(x.w) && t.includes(y.w)));
    return [...new Set(hits.map((x) => x.name))];
  }
  const findKind = (t) => { const k = KIND_WORDS.find(([, list]) => hasAny(t, list)); return k ? k[0] : null; };
  // その言葉だけを入れたとき（種類の名前・言い方、病気の名前・言い方、一覧がない病気）は、ほかの読み方より先に当てる（2026-12-19 もれの検査）
  // 例: 「のどの腫れをおさえる薬」（腫れ → 急ぎ）、「乳酸菌の薬」（乳酸菌 → 食べ物）、「きかんしえん」（きかん → 効かん）、「突発性発疹」（発疹 → 副作用）
  const EXACT_KIND = new Map();
  Object.keys(KINDS || {}).forEach((k) => EXACT_KIND.set(norm(KINDS[k].label), k));
  KIND_WORDS.forEach(([k, list]) => list.forEach((w) => { if (!EXACT_KIND.has(w)) EXACT_KIND.set(w, k); }));
  // 同じ言葉が2つの病気にあるとき（「下痢」は、胃腸炎と下痢）は、両方を返す（2026-12-26）
  const EXACT_DISEASE = new Map();
  (DISEASES || []).forEach((x) => EXACT_DISEASE.set(norm(x.name), [x.name]));
  DISEASE_WORDS.forEach((x) => {
    const list = EXACT_DISEASE.get(x.w) || [];
    if (!list.includes(x.name)) list.push(x.name);
    EXACT_DISEASE.set(x.w, list);
  });
  // 病気の名前の読みの中に、医療上の判断の言葉が入ってしまうもの（「きかんしえん」の「きかん」）。判断の言葉を探す前に抜く
  const PRO_MASK = ["きかんしえん", "夜泣きかんしゃく", "よなきかんしゃく"].map(norm);
  // 薬袋の形（細粒・顆粒など）が、サイトの薬の形とちがうか（index.html の検索と同じ決まり。例: メプチン顆粒 → メプチンドライシロップ とは決めない）
  const FORM_LIST = ["ドライシロップ", "細粒", "顆粒", "原末", "散"].map(norm);
  const formsIn = (s) => FORM_LIST.filter((f) => s.includes(f));
  const formDiffers = (t, x) => { const q = formsIn(t), n = formsIn(norm(x.name + (x.genericForm || ""))); return q.length > 0 && n.length > 0 && !q.some((f) => n.includes(f)); };

  // ---- 年齢 ----
  // 0歳・赤ちゃん → baby、2〜3歳 → toddler、4歳から → kid。1歳は、0〜1歳と1〜3歳のどちらにも入るので、決めずに聞く
  const KANJI_NUM = { "ゼロ": 0, "零": 0, "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10 };
  const BABY = words(["赤ちゃん", "あかちゃん", "乳児", "新生児", "生後", "ねんね", "離乳食前"]);
  const TODDLER = words(["イヤイヤ期", "いやいや期", "魔の2歳", "魔の二歳"]);
  const KID = words(["年中", "年長", "小学生", "小学", "小1", "小2", "小3", "小4", "小5", "小6", "園児", "幼稚園児"]);
  function findAge(t) {
    let n = null;
    const y = t.match(/(\d{1,2})(?:歳|サイ(?!ズ))/);
    if (y) n = Number(y[1]);
    else {
      for (const [k, v] of Object.entries(KANJI_NUM)) if (t.includes(norm(k) + "歳")) n = v;
      // ひらがなの歳（前がカタカナでないときだけ。「なにさい」の中の「にさい」を2歳にしない）
      if (n === null) for (const [k, v] of [["ゼロサイ", 0], ["イツサイ", 1], ["ニサイ", 2], ["サンサイ", 3], ["ヨンサイ", 4], ["ゴサイ", 5], ["ロクサイ", 6]]) if (new RegExp("(?:^|[^ァ-ヴ])" + k).test(t)) n = v;
    }
    const m = t.match(/(\d{1,2})(?:[ヶケカ]月|カゲツ)/);
    if (n === null && m) return Number(m[1]) < 12 ? "baby" : Number(m[1]) <= 18 ? null : "toddler";
    if (n !== null) return n === 0 ? "baby" : n === 1 ? null : n <= 3 ? "toddler" : "kid";
    if (hasAny(t, BABY)) return "baby";
    if (hasAny(t, TODDLER)) return "toddler";
    if (hasAny(t, KID)) return "kid";
    return undefined; // 年齢の話なし（null は「1歳前後なので聞く」）
  }

  // ---- サイトにない薬の名前かもしれない言葉 ----
  // カタカナ4文字以上の言葉（または「○○湯」「○○散」）で、登録したどの言葉にも当たらないもの。薬の名前とは言い切れないので、「見つかりませんでした」と出す
  const STOP = words(W.notDrug);
  const ALL_WORDS = [...new Set([...Object.values(L).flat(), ...KIND_WORDS.flatMap(([, list]) => list), ...DISEASE_WORDS.map((x) => x.w), ...TERMS.map((x) => x.n), ...BABY, ...TODDLER, ...KID, ...STOP])].filter((w) => w.length >= 2);
  function unknownName(raw, rest) {
    const s = String(raw).normalize("NFKC");
    const cands = [...(s.match(/[ァ-ヴー]{4,}/g) || []), ...(s.match(/[一-龠]{2,7}[湯散]/g) || [])];
    return cands.find((r) => {
      const c = norm(r);
      // 「ビクビク」「ペコペコ」のような、くり返しの言葉は、薬の名前にしない
      if (/^(.{2,3})\1$/.test(c)) return false;
      return c.length >= 3 && rest.includes(c) && !ALL_WORDS.some((w) => c.includes(w) || w.includes(c));
    }) || null;
  }

  // ---- 文を読んで、答えの種類を決める ----
  // state: { last: {i, viaGeneric} | null, waiting: 文字, age: "baby" | "toddler" | "kid" | null }
  function reply(raw, state) {
    const t = norm(raw);
    if (!t) return { type: "guide", why: "unknown" };
    const carried = state.waiting || "";
    const both = carried + " " + raw, keep = normKeep(both);
    const drugs = findDrugs(t);
    // カタカナのひと続き（薬の名前と、食べ物ではない言葉は抜く）
    const runsOf = (text, groups) => (String(text).normalize("NFKC").match(/[ァ-ヴー]{3,}/g) || []).map((label) => {
      let n = norm(label);
      for (const g of groups) n = n.split(g.key).join("");
      for (const x of NOT_FOOD) n = n.split(x).join("");
      return { n, label };
    }).filter((r) => r.n.length >= 3);
    const foodsNow = findFoods(NOT_FOOD.reduce((s, x) => s.split(x).join("\u0004"), drugs.rest), keep, runsOf(raw, drugs.groups), soft(raw));
    const rest = foodsNow.rest;
    const age = findAge(t);
    // 1歳（null）と言われたら、前に聞いた年齢は使わない
    if (age !== undefined) state.age = age;
    const done = (a) => { if (a.type !== "choose" && a.type !== "disease" && a.type !== "kind" && a.type !== "kampo" && !(a.type === "guide" && a.keep) && !a.keepWaiting) state.waiting = ""; return a; };
    // 話していた薬: この文に薬の名前が1つだけあれば、その薬にする。ほかの薬の話が出たら（候補が複数、名前が2つ以上）、前の薬は使わない
    if (drugs.groups.length === 1 && drugs.groups[0].hits.length === 1) state.last = { i: drugs.groups[0].hits[0].i, viaGeneric: drugs.groups[0].hits[0].viaGeneric };
    else if (drugs.groups.length > 0) state.last = null;

    if (EXACT_KIND.has(t)) return { type: "kind", key: EXACT_KIND.get(t) };

    // 1. 急ぐことがある言葉
    if (isUrgent(t, { hasDrug: drugs.groups.length > 0, hasFood: foodsNow.terms.length > 0 })) return done({ type: "pro", urgent: true });

    // その言葉だけを入れたとき（上の EXACT_KIND、EXACT_DISEASE）。急ぐ言葉のほうが先（「のどが腫」は急ぎのまま）。種類の名前だけは、急ぐ言葉より先に見る
    if (EXACT_DISEASE.has(t)) return { type: "disease", names: EXACT_DISEASE.get(t).slice() };
    if (L.diseaseUnknown.includes(t)) return done({ type: "guide", why: "disease" });

    // 「別の薬だよ」と言われたら、話していた薬を取り消す（この後の、どの答えよりも先に）
    if (hasAny(rest, RESET)) state.last = null;

    // 2. 医療上の判断になること（「混合の粉薬を飲んだあと吐いた」のように、薬どうしの言葉があっても、こちらを先に見る）
    // 薬の名前を抜いた残りで見る（「オラペネム」の中の「ネム」を、眠気の話とまちがえないため）
    // 食べ物の言葉は残したまま見る（「ごはんまえ」のように、食べ物の言葉が入った聞き方があるため）
    const noDrug = PRO_MASK.reduce((s, x) => s.split(x).join("\u0005"), drugs.rest);
    const after = hasAny(noDrug, L.afterSym) && (drugs.groups.length > 0 || hasAny(noDrug, L.afterCtx));
    // 「0.5gでいい？」のように、数と単位で量を聞いている文
    const dose = /\d(?:G|MG|ΜG|ML|CC|グラム|ミリ|マイクロ)/.test(noDrug);
    // 「倍飲ませてもいい？」のように、量を増やす話（水やごほうびの量のときは入れない）
    const more = /(?:倍|多メニ|多ク|オオメニ|オオク).{0,4}(?:ノマセ|アゲ|ニシテ|ニシタ)/.test(noDrug) && !(OTHER_THING.test(t) && !MEDICINE.test(t) && drugs.groups.length === 0);
    if (hasAny(noDrug, L.pro) || after || dose || more) return done({ type: "pro", urgent: false, offerHowto: t.includes("吐") || hasAny(rest, L.howto) });

    // 3. 薬どうし（1つの袋に混ぜて出された）。薬の名前が2つ以上あるときも、薬どうしの画面へ
    if (hasAny(rest, L.combo)) return done({ type: "combo" });
    const distinct = [...new Set(drugs.groups.map((g) => g.hits.map((h) => h.i).sort().join(",")))];
    if (distinct.length >= 2) return done({ type: "combo" });

    // 4. 粉薬ではない形（「ドライシロップ」は粉薬なので外す）
    const formText = rest.split(norm("ドライシロップ")).join("");
    const nonpowder = hasAny(formText, L.nonpowder);
    if (nonpowder && drugs.groups.length > 0) { state.last = null; return done({ type: "nonpowder" }); }

    // 5. 決まった答えのあるもの（粉ミルク、水、服薬ゼリー、作り置き）
    const special = (k) => foodsNow.terms.some((x) => x.special === k);
    if (special("milk")) return done({ type: "milk" });
    if (special("jelly")) return done({ type: "jelly" });
    if (hasAny(rest, L.store)) return done({ type: "store" });

    // 6. 薬の名前
    const wantHowto = hasAny(rest, L.howto) || hasAny(rest, L.sos);
    if (drugs.groups.length === 1) {
      const hits = drugs.groups[0].hits;
      // 薬袋の形がちがうときは、決めずに「○○ですか？」と聞く
      const differ = hits.every((h) => formDiffers(t, DRUGS[h.i]));
      if (differ) {
        // 同じ名前で、その形の薬が「準備中」にあるとき（例: ポララミン散。サイトにあるのはドライシロップ）は、「準備中」と答える（2026-12-25）
        const prepSame = findPreparing(t);
        if (prepSame && !formDiffers(t, prepSame)) { state.last = null; return done({ type: "preparing", name: prepSame.name }); }
        state.waiting = both; state.last = null; return { type: "choose", hits, confirm: true };
      }
      if (hits.length > 1) { state.waiting = both; return { type: "choose", hits, confirm: false }; }
      const wholeDrugs = findDrugs(norm(both));
      const whole = findFoods(NOT_FOOD.reduce((s, x) => s.split(x).join("\u0004"), wholeDrugs.rest), keep, runsOf(both, wholeDrugs.groups), soft(both)).terms.filter((x) => !x.special);
      if (special("water") && whole.length === 0) return done({ type: "water" });
      if (whole.length > 0) return done({ type: "mix", ...hits[0], ...resolveFoods(DRUGS[hits[0].i].name, whole) });
      return done({ type: "drug", ...hits[0], offerHowto: wantHowto });
    }
    const prep = findPreparing(t);
    if (prep && !formDiffers(t, prep)) { state.last = null; return done({ type: "preparing", name: prep.name }); }
    if (special("water")) return done({ type: "water" });

    const foodTerms = foodsNow.terms.filter((x) => !x.special);
    const keepFoods = () => { state.waiting = foodTerms.length ? raw : carried; };

    // 7. 病気の名前、薬の種類（食べ物も聞かれていたら、薬を選んだあとに答える）
    // 「便秘薬」「吐き気止め」のように薬の種類を言っていれば、病気の名前より先に、その種類を出す
    const kind = findKind(rest);
    if (kind) { keepFoods(); return { type: "kind", key: kind }; }
    // 食べ物の言葉を抜いたあとの印を取ってから見る（「かぜ ヨーグルト」の「かぜ」が、短い言葉でも当たるように）
    let diseases = findDiseases(rest);
    if (diseases.length === 0) diseases = findDiseases(rest.replace(/[\u0000-\u001f]/g, ""));
    if (diseases.length > 0) { keepFoods(); return { type: "disease", names: diseases }; }
    if (hasAny(rest, L.kampo)) { keepFoods(); return { type: "kampo" }; }

    // 8. 打ちまちがいかもしれない薬の名前
    const fuzzy = fuzzyDrugs(raw);
    if (fuzzy.length > 0) { state.waiting = both; state.last = null; return { type: "choose", hits: fuzzy, confirm: true }; }

    // サイトにない薬の名前かもしれない言葉
    // 長い文で「飲まない」などの話もあるときは、カタカナの言葉（キャラクターや道具の名前）を薬の名前と決めつけず、飲ませ方を出す
    const unknown = unknownName(raw, rest);
    if (unknown && !(wantHowto && t.length > norm(unknown).length + 6)) state.last = null;
    if (unknown && !(wantHowto && t.length > norm(unknown).length + 6)) return done({ type: "notfound", word: unknown, offerHowto: wantHowto });

    // 9. 食べ物だけ（話していた薬があればその薬で答える。なければ、どの薬かを聞く）
    if (foodTerms.length > 0) {
      if (state.last) return done({ type: "mix", ...state.last, ...resolveFoods(DRUGS[state.last.i].name, foodTerms) });
      state.waiting = raw;
      return { type: "guide", why: "food", keep: true };
    }
    if (hasAny(rest, L.diseaseUnknown) || hasAny(noDrug, L.diseaseUnknown)) return done({ type: "guide", why: "disease" });
    // 座薬と目薬は、動画がある（2026-12-23 ユーザーの指示「見れるようにして」）
    const formVideo = hasAny(formText, L.zayaku) ? "zayaku" : hasAny(formText, L.megusuri) ? "megusuri" : null;
    if (formVideo) return done({ type: "video", key: formVideo });
    if (nonpowder) return done({ type: "nonpowder" });
    if (hasAny(rest, L.color)) return done({ type: "guide", why: "color" });

    // 10. つらい・飲まない・やり方 → 飲ませ方（年齢が分かっていれば、その年齢で）
    // 「飲めた！泣きそう」のような、うれしい報告（「でも」「のに」「飲まない」が一緒なら、困っている話）
    // 短い文で、体の話や「？」がないときだけ、ほめる。体の話が一緒なら、のがした急ぎの文かもしれないので、医師・薬剤師へ
    const restP = rest.replace(/(?:泣カ|ナカ|嫌ガラ|イヤガラ|コボサ|吐カ|ハカ|出サ|ダサ|グズラ|怒ラ|オコラ|暴レ|アバレ|逃ゲ|ニゲ)(?:ナイデ|ズニ?|ナクテ|ナカツタ)|苦クナイ|ニガクナイ|マズクナイ/g, "");
    if (hasAny(restP, L.praise) && !hasAny(restP, NEG)) {
      // 「笑顔」「顔色もいい」は、体の心配ではない
      const body = hasAny(t.replace(/笑顔|深呼吸|得意顔|寝顔|泣キ顔|ドヤ顔|変顔|息子|顔色(?:モ|ガ|ハ)?(?:イイ|良|ヨイ|ヨク|ヨカ)/g, ""), BODY);
      if (body) return done({ type: "pro", urgent: false, offerHowto: false });
      if (t.length <= 18 && !/[?？]/.test(String(raw))) return done({ type: "say", key: "praise" });
    }
    const sos = hasAny(rest, L.sos);
    const taste = hasAny(rest, L.taste);
    if (hasAny(rest, L.howto) || sos) {
      // 「苦くて飲まない」のように味の話もあれば、薬の名前も聞けるように案内にする
      if (taste && !state.last && age === undefined && !sos) return done({ type: "guide", why: "taste" });
      return done({ type: "howto", age: age === undefined ? state.age || null : age, sos });
    }
    // 11. 味の話、何に混ぜる？（話していた薬があれば、その薬のカード）
    if (taste || hasAny(rest, L.mixq)) return done(state.last ? { type: "drug", ...state.last, offerHowto: false } : { type: "guide", why: taste ? "taste" : "food" });
    // 12. 年齢だけ
    if (age !== undefined) return done({ type: "howto", age: age || null, sos: false, keepWaiting: true });

    // 13. あいさつ など
    if (hasAny(rest, L.thanks)) return done({ type: "say", key: "thanks" });
    if (hasAny(rest, L.about)) return done({ type: "guide", why: "about" });
    if (hasAny(rest, L.hello)) return done({ type: "guide", why: "hello" });

    // 14. 名前の出だしだけ
    const prefix = prefixDrugs(t);
    if (prefix.length === 1) { state.last = prefix[0]; return done({ type: "drug", ...prefix[0], offerHowto: false }); }
    if (prefix.length > 1) { state.waiting = carried; state.last = null; return { type: "choose", hits: prefix, confirm: false }; }

    return done({ type: "guide", why: "unknown" });
  }

  return { reply, norm, marksOf, foodsOf };
}
if (typeof module !== "undefined") module.exports = createChatBrain;
