// 薬情（お薬の説明書）の写真から読んだ文字の中に、サイトの薬の名前があるかを探す（見本。2026-12-24）
// AI は使わない。読んだ文字と、サイトのデータ（data.js）の名前を見くらべるだけ。
// 読んだ文字は、どこにも送らない。画面に出すのは try_ocr.html。同じしくみを tools/ocr_test.cjs で確かめる。
function createOcrMatch(D) {
  const { DRUGS, PREPARING } = D;

  // ---- 文字をそろえる ----
  // 半角カナ → 全角、小さい字 → 大きい字、DS → ドライシロップ、のばす音・空白・記号は取る
  const SMALL = "ァィゥェォッャュョヮ", LARGE = "アイウエオツヤユヨワ";
  const toKata = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
  // 写真では、薬の名前はカタカナで書いてある。ひらがなを全部カタカナにすると、説明の文（「これはなんの…」）が
  // 薬の名前（バナン）に見えてしまう。なので、形がそっくりな字（へ り や も せ）だけをカタカナにする。
  // 手で入れた文字（typed）のときは、ひらがなを全部カタカナにする（「くらりす」でも探せるように）
  const ALIKE = { へ: "ヘ", べ: "ベ", ぺ: "ペ", り: "リ", や: "ヤ", も: "モ", せ: "セ" };
  // 写真の文字で、カタカナとまちがえて読まれやすい漢字・記号（力 → カ、口 → ロ、半角の ｶﾛ → 加 など）と、
  // 漢方の名前で、中国の字や古い字で読まれやすい漢字（汤 → 湯 など）
  const LOOK = [["力", "カ"], ["口", "ロ"], ["二", "ニ"], ["工", "エ"], ["夕", "タ"], ["卜", "ト"], ["八", "ハ"], ["千", "チ"], ["才", "オ"], ["加", "カロ"], ["一", ""], ["|", ""], [">", "フ"], ["仆", "イト"],
    ["汤", "湯"], ["麥", "麦"], ["枣", "棗"], ["门", "門"], ["龙", "竜"], ["龍", "竜"], ["陈", "陳"], ["黃", "黄"], ["补", "補"], ["颗", "顆"], ["剂", "剤"]];
  // mark: 空白のあった所に、しるし（\u0001）を残す（言葉の切れ目を知るため）。読点（、）の所には \u0002。どちらも find の中で取りのぞく
  function norm(v, typed, mark) {
    let s = String(v).normalize("NFKC");
    s = (typed ? toKata(s) : s.replace(/[へべぺりやもせ]/g, (c) => ALIKE[c])).toUpperCase().replace(/DS/g, "ドライシロップ");
    for (const [a, b] of LOOK) s = s.split(a).join(b);
    s = s.replace(/[ァィゥェォッャュョヮ]/g, (c) => LARGE[SMALL.indexOf(c)]);
    if (mark) s = s.replace(/[\s　]+/g, "\u0001").replace(/[、，,]/g, "\u0002");
    // のばす音は、写真では、いろいろな横棒に読まれる（— – ‒ ‑ − ─ ━）。どれも取る
    // （「力口ナ—ル錠200」を「カロナール錠」と読めないと、錠剤だと分からず、「記号」の欄の「カロナール200」から細粒が出てしまう。2026-12-26）
    return s.replace(/[\s　ー―‐\-~〜—–‒‑−─━、。，．,.!?！？「」『』()（）\[\]・:：;；"'“”‘’〝〟…_゛゜°º˚*^`´]/g, "");
  }
  // にごり点（゛゜）は、小さい字や半角カナの写真では読めないことが多い。
  // 4文字からの名前は、にごり点のあるなしを同じ字として見くらべる（3文字の名前は、にごり点まで合ったときだけ）
  const VOICED = "ガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポヴ", PLAIN = "カキクケコサシスセソタチツテトハヒフヘホハヒフヘホウ";
  const fold = (s) => s.replace(/[ガ-ヴ]/g, (c) => { const i = VOICED.indexOf(c); return i < 0 ? c : PLAIN[i]; });
  const K = (v) => { const r = norm(v, true); return r.length <= 3 ? { s: r, f: fold(r), raw: true } : { s: fold(r), f: fold(r), raw: false }; };

  // ---- 薬の名前 ----
  // 薬袋の名前から、形の言葉を取った「呼び名」（例: クラリスドライシロップ → クラリス）でも当てる
  const FORMS = ["小児用", "乳幼児用", "ドライシロップ", "配合内用剤", "配合散", "散剤", "細粒", "顆粒", "微粒N", "エキス散", "散", "漢方"].map((f) => norm(f, true));
  const stem = (name) => FORMS.reduce((s, f) => s.split(f).join(""), norm(name, true));
  function keysOf(d) {
    const st = stem(d.name);
    const own = [...new Set([st, st.replace(/[A-Z]+$/, ""), ...(d.also || []).map((a) => norm(a, true))])].filter((k) => k.length >= 3).map(K);
    const gen = d.generic && norm(d.generic, true).length >= 4 ? [K(d.generic)] : [];
    // 形までふくめた名前（例: アスベリン散）は、ぴったり読めたときだけ当てる（「…ドライシロップ」が、ほかの薬に近いと出ないように）
    const full = K(norm(d.name, true).split(norm("漢方")).join(""));
    return { own, gen, full, stem: fold(st) };
  }
  // 名前のすぐ後ろの「形」の言葉を見る。サイトにあるのは粉薬なので、錠・カプセル・テープなどの薬は出さない
  // （「カロナール錠200」で、カロナール細粒を出さない）。返すのは 1: 粉、-1: 粉でない、0: 分からない
  // 「粒」: 細粒・顆粒の「細」「顆」が、ほかの字に読まれることがある（總粒、颗粒 など）
  const POW = ["ドライシロップ", "シロップ用", "細粒", "顆粒", "微粒", "粒", "散", "末", "内用剤", "エキス"].map((w) => fold(norm(w, true)));
  const OTH = ["錠", "カプセル", "テープ", "パップ", "坐剤", "坐薬", "座薬", "軟膏", "クリーム", "ローション", "点眼", "点鼻", "点耳", "吸入", "内用液", "液", "外用", "シロップ", "ゼリー", "貼付", "スプレー", "噴霧", "エアゾール", "トローチ", "ゲル", "注射", "静注", "OD"].map((w) => fold(norm(w, true)));
  function formAfter(f, end) {
    const w = f.slice(end, end + 12);
    let p = 99, o = 99;
    for (const x of POW) { const i = w.indexOf(x); if (i >= 0 && i < p) p = i; }
    for (const x of OTH) { const i = w.indexOf(x); if (i >= 0 && i < o) o = i; }
    return p === 99 && o === 99 ? 0 : p <= o ? 1 : -1;
  }
  // 名前のすぐ後ろにある、粉の形の言葉そのもの（なければ null）
  function powAfter(f, end) {
    const w = f.slice(end, end + 12);
    let p = 99, word = null;
    for (const x of POW) { const i = w.indexOf(x); if (i >= 0 && i < p) { p = i; word = x; } }
    return word;
  }
  const KEYS = DRUGS.map(keysOf);
  // 同じ呼び名の薬（アスベリン散 と アスベリンドライシロップ）を、形の言葉で見分けるための表
  const FORMS_OF = DRUGS.map((d) => { const f = fold(norm(d.name, true)); return POW.filter((x) => f.includes(x)); });
  const SIBLING = KEYS.map((k, i) => DRUGS.map((_, j) => j).filter((j) => j !== i && KEYS[j].stem === k.stem));
  const PREP = PREPARING.map(keysOf);
  // 名前に、粉の形の言葉がない薬（アスピリン、酸化マグネシウム、漢方など）。成分の名前そのものなので、注意の文にもよく出てくる
  const BARE = new Set(DRUGS.map((_, i) => KEYS[i]).filter((_, i) => FORMS_OF[i].length === 0));

  // 半角カナの写真で、形がそっくりなために読みまちがえやすい字（読まれた字 → 本当の字）。ちがいを、半分に数える
  const CONF = { "7": "アラ", A: "ヘ", "Λ": "ヘ", F: "チ", I: "エ" };
  const REV = {};
  for (const c in CONF) for (const k of CONF[c]) (REV[k] = REV[k] || []).push(c);
  // 形が似ているカタカナ（読みまちがいとして、ふつうに数える）
  const SIM = new Set();
  for (const p of ["シツ", "シン", "ツン", "ソン", "ソツ", "ソリ", "クタ", "クケ", "クワ", "ワウ", "ワフ", "ウフ", "フラ", "ウラ", "スヌ", "コユ", "コロ", "ユヨ", "チテ", "テナ", "ナメ", "ノメ", "ルレ", "アマ", "カナ", "ニミ", "ホオ"]) { SIM.add(p); SIM.add(p[1] + p[0]); }
  const isKana = (c) => c >= "ァ" && c <= "ヺ", isKanji = (c) => c >= "一" && c <= "鿿";
  // 1文字のちがいを、どれだけ重く数えるか。
  //   カタカナが、形の似ていない別のカタカナになっている（漢字どうしも同じ）のは、読みまちがいより「別の名前」のことが多いので、重く数える
  //   （「オフロキサシン」から「トスフロキサシン」を、「アスピリン」から「アスベリン」を出さない）
  const subCost = (c, k) => (CONF[c] && CONF[c].indexOf(k) >= 0 ? 0.5 : SIM.has(c + k) ? 1 : (isKana(c) && isKana(k)) || (isKanji(c) && isKanji(k)) ? 1.5 : 1);

  // 名前のすぐ後ろを見て、説明の文の中に出てきただけかを決める（「アセトアミノフェンを含む他の薬」「アスピリンや他の解熱鎮痛薬で喘息が…」）
  // strict: 成分の名前（一般名と、BARE の薬）。注意の文によく出てくるので、読点・ひらがな・「製剤」などが続くときも、数えない（2026-12-28）
  const PARTICLE = "のをがはとにでな", TALK = ["喘息", "過敏", "アレルギー", "含有", "製剤", "以外", "等", "系"].map((w) => norm(w));
  function inTalk(l, end, strict) {
    const c = l.r[end], n = l.r[end + 1] || "";
    if (c && PARTICLE.includes(c)) return true;
    if ((c === "ヤ" || c === "モ") && !isKana(n)) return true; // もとは「や」「も」（norm が、形のそっくりなカタカナにしている）。「ヤクルト」などの会社の名前は残す
    return strict && (l.comma.has(end) || (!!c && /[ぁ-ゖ]/.test(c)) || TALK.some((w) => l.r.startsWith(w, end)));
  }
  // もっと長い言葉の後ろ半分か（「バイアスピリン」の「アスピリン」）。すぐ前に、カタカナが2文字以上つながっているとき
  const inWord = (l, at) => at > 1 && !l.brk.has(at) && !l.brk.has(at - 1) && isKana(l.r[at]) && isKana(l.r[at - 1]) && isKana(l.r[at - 2]);

  // 行の中に、名前に近い文字の並びがあるか（読みまちがいを、少しだけゆるす）
  // 返すのは、ちがいの重さ（なければ 99）と、行の中の始まり・終わりの場所
  // 4〜5文字の名前は1文字、6文字からは2文字まで。3文字の名前は、ぴったりのときだけ
  // has: 行にある字の集まり。名前の字が、行に足りないときは、くわしく見くらべない（速くするため。結果は変わらない）
  function near(line, k, has) {
    const allow = k.length >= 6 ? 2 : k.length >= 4 ? 1 : 0, NO = { miss: 99, end: 0, start: 0 };
    if (!allow || line.length < k.length - allow) return NO;
    if (has) { let lack = 0; for (let j = 0; j < k.length; j++) if (!has.has(k[j]) && !(REV[k[j]] && REV[k[j]].some((c) => has.has(c))) && ++lack > allow) return NO; }
    let prev = new Array(k.length + 1).fill(0).map((_, j) => j), prevS = new Array(k.length + 1).fill(0), best = 99, end = 0, start = 0;
    for (let i = 1; i <= line.length; i++) {
      const cur = [0], curS = [i], c = line[i - 1];
      for (let j = 1; j <= k.length; j++) {
        const kc = k[j - 1];
        let v = prev[j - 1] + (c === kc ? 0 : subCost(c, kc)), s = prevS[j - 1];
        if (prev[j] + 1 < v) { v = prev[j] + 1; s = prevS[j]; } // 行に、よけいな字がある
        if (cur[j - 1] + 1 < v) { v = cur[j - 1] + 1; s = curS[j - 1]; } // 名前の字が、行にない
        cur[j] = v; curS[j] = s;
      }
      if (cur[k.length] < best) { best = cur[k.length]; end = i; start = curS[k.length]; }
      prev = cur; prevS = curS;
    }
    return best <= allow ? { miss: best, end, start } : NO;
  }

  // 読んだ文字（行ごと）から、薬を探す。opt.typed: 手で入れた文字（ひらがなでも探す）
  // 返すもの: sure（名前がそのまま読めた薬。form が 1 なら、粉の形の言葉まで読めた）、maybe（1〜2文字ちがいで当たった薬）、preparing（準備中の薬）
  function find(text, opt) {
    const typed = !!(opt && opt.typed);
    // brk: 行の中で、前に空白があった場所（言葉の切れ目）
    const lines = [...new Set(String(text).split(/\n+/).map((l) => norm(l, typed, true)))].map((m) => {
      const brk = new Set(), comma = new Set(); let r = "";
      for (const ch of m) { if (ch === "\u0001") brk.add(r.length); else if (ch === "\u0002") comma.add(r.length); else r += ch; }
      const f = fold(r);
      return { r, f, has: new Set(f), brk, comma };
    }).filter((l) => l.r.length >= 3);
    // 1. ぴったり読めた名前を、先に全部ひろう（どの行の、どこにあったかも覚える）
    const spans = lines.map(() => []);
    const exact = (keys) => {
      let best = null, pow = false, oth = false;
      lines.forEach((l, li) => {
        for (const [list, gen] of [[keys.own, false], [keys.gen, true], [[keys.full], false]]) for (const k of list) {
          const at = (k.raw ? l.r : l.f).indexOf(k.s);
          if (at < 0) continue;
          spans[li].push([at, at + k.s.length]);
          const bare = BARE.has(keys), strict = gen || bare;
          if (!typed && (inTalk(l, at + k.s.length, strict) || (strict && inWord(l, at)))) continue; // 説明の文の中に出てきただけ、または、別の薬の名前の一部
          const fm = k === keys.full && !bare ? 1 : formAfter(l.f, at + k.s.length); // 名前に形の言葉がない薬は、後ろの言葉で、粉か錠かを見る
          if (fm > 0) pow = true; else if (fm < 0) oth = true;
          if (!best || k.s.length > best.key.length || (k.s.length === best.key.length && best.gen && !gen)) best = { miss: 0, key: k.f, gen };
        }
      });
      if (best && oth && !pow) best.other = true; // 粉でない形（錠など）としてだけ書いてある
      if (best) best.pow = pow; // 名前のすぐ後ろに、粉の形の言葉（細粒・ドライシロップなど）まで読めた
      return best;
    };
    const hits = DRUGS.map((d, i) => exact(KEYS[i]));
    const preparing = PREPARING.filter((p, i) => { const b = exact(PREP[i]); return b && !b.other; }).map((p) => p.name);
    // 2. ぴったりでなかった薬は、1〜2文字ちがいで探す。ぴったり読めたほかの名前と重なる所は、数えない
    //    （「クラリチン」と読めた所から「クラリス」を出さない）
    //    ただし、ぴったり読めた名前より長い名前は残す（「セチリジン」と読めた所が、じつは「レボセチリジン」の一部のとき）
    //    長い名前は、ぴったり読めた所からはみ出した分のうち、1文字でも合っているときだけ残す（「セチリジン」だけの行から「レボセチリジン」を出さない）
    const overlaps = (li, a, b, miss) => spans[li].some(([s, e]) => Math.min(b, e) - Math.max(a, s) >= Math.min(b - a, e - s) / 2 && (e - s >= b - a || miss >= b - a - (e - s)));
    const fuzzy = (keys) => {
      let best = null;
      lines.forEach((l, li) => {
        for (const [list, gen] of [[keys.own, false], [keys.gen, true]]) for (const k of list) {
          if (k.raw) continue;
          const r = near(l.f, k.s, l.has);
          if (r.miss === 99 || overlaps(li, r.end - k.s.length, r.end, r.miss) || formAfter(l.f, r.end) < 0) continue;
          if (!typed && inTalk(l, r.end, gen || BARE.has(keys))) continue; // 説明の文の中に出てきただけ
          if (!typed && !k.s.includes("ヤ") && /[一-鿿]ヤ/.test(l.r.slice(r.start, r.end))) continue; // 「大量の牛乳やカルシウム」から「乳酸カルシウム」を出さない
          // カタカナの言葉のとちゅうから始まる当たりは、数えない（「オフロキサシン」の「サシン」から、ザジテンを出さない）
          if (r.start > 0 && !l.brk.has(r.start) && isKana(l.f[r.start - 1]) && isKana(l.f[r.start])) continue;
          if (!best || r.miss < best.miss || (r.miss === best.miss && k.s.length > best.key.length)) best = { miss: r.miss, key: k.f, gen, after: powAfter(l.f, r.end), at: [li, r.start, r.end] };
        }
      });
      return best;
    };
    let sure = [];
    const maybe = [];
    DRUGS.forEach((d, i) => {
      const b = hits[i] || fuzzy(KEYS[i]);
      if (!b || b.other) return;
      (b.miss === 0 ? sure : maybe).push({ i, name: d.name, viaGeneric: b.gen && !!d.generic, miss: b.miss, key: b.key, form: b.pow ? 1 : 0, after: b.after || null, at: b.at || null });
    });
    // 同じ呼び名の薬がいくつかあるとき（アスベリン散 と アスベリンドライシロップ）は、形まで読めたほうだけを残す
    const full = (h) => h.key.length > KEYS[h.i].stem.length;
    sure = sure.filter((h) => full(h) || !sure.some((o) => o !== h && full(o) && KEYS[o.i].stem === KEYS[h.i].stem));
    // 同じ文字で当たったとき、薬の名前そのもので当たった薬があれば、一般名で当たっただけの薬は出さない
    //    （「カルボシステインDS」と書いてあるのに、ムコダインも出る、をなくす）
    sure = sure.filter((h) => !h.viaGeneric || !sure.some((o) => o !== h && !o.viaGeneric && o.key.includes(h.key)));
    // ぴったり当たった名前を、中にふくむだけの短い名前は捨てる（長い名前を取る）。
    // 「もしかして」の長い名前の中にふくまれるときも捨てる（「レボセチリジン」が1文字ちがいのとき、「セチリジン」を出さない）
    sure = sure.filter((a) => ![...sure, ...maybe].some((b) => b !== a && b.key.length > a.key.length && b.key.includes(a.key)));
    // 「もしかして」にも、同じ決まりを当てる
    //   同じ呼び名の薬がいくつかあって、後ろの形の言葉が、きょうだいの薬のほうに合うときは、出さない（「アスベリン散」で、ドライシロップを出さない）
    let may = maybe.filter((h) => !h.after || h.viaGeneric || FORMS_OF[h.i].includes(h.after) || !SIBLING[h.i].some((j) => FORMS_OF[j].includes(h.after)));
    //   同じ場所の文字から、いくつかの薬が出たときは、いちばん近いものを残す（「アスΛ゛リン散」から、アスベリン散だけを出し、アスピリンは出さない）。
    //   近さが同じなら、後ろの形の言葉（散・細粒など）が、名前に合うほうを残す（2026-12-28）
    const fit = (h) => (h.after && FORMS_OF[h.i].includes(h.after) ? 1 : 0);
    const samePlace = (a, b) => a.at && b.at && a.at[0] === b.at[0] && Math.min(a.at[2], b.at[2]) - Math.max(a.at[1], b.at[1]) >= Math.min(a.at[2] - a.at[1], b.at[2] - b.at[1]) / 2;
    may = may.filter((h) => !may.some((o) => o !== h && samePlace(h, o) && (o.miss < h.miss || (o.miss === h.miss && fit(o) > fit(h)))));
    const all = () => [...sure, ...may];
    //   薬の名前そのもので当たった薬があれば、一般名で当たっただけの薬は出さない
    may = may.filter((h) => !h.viaGeneric || !all().some((o) => o !== h && !o.viaGeneric && o.key.includes(h.key)));
    //   ほかの長い名前の中にふくまれる短い名前は出さない（「レボセチリジン」が1文字ちがいのとき、「セチリジン」を出さない）
    may = may.filter((a) => !all().some((b) => b !== a && b.key.length > a.key.length && b.key.includes(a.key)));
    return { sure, maybe: may.sort((a, b) => a.miss - b.miss).slice(0, 5), preparing };
  }

  // 画面に出す「読み取った名前」のうち、名前がそのまま読めた薬（sure）の所だけ、データの字にそろえる（「アスペリン散」→「アスベリン散」）。
  // にごり点・小さい字・のばす音は、同じ字と見て当てているので、その分だけを直す。ほかの字は、読めたまま（2026-12-28）
  const FORM_RE = /小児用|乳幼児用|幼児用|ドライシロップ|配合内用剤|配合散|散剤|細粒|顆粒|微粒N|エキス散|散|（漢方）/g;
  const SPELL = DRUGS.map((d) => [...new Set([d.name.replace(FORM_RE, ""), ...(d.also || []), d.generic].filter((s) => s && norm(s, true).length >= 3))].sort((a, b) => b.length - a.length));
  function spell(name, ids) {
    for (const i of ids) for (const s of SPELL[i]) if (name.includes(s)) return name;
    for (const i of ids) for (const s of SPELL[i]) {
      const k = fold(norm(s, true));
      for (let a = 0; a < name.length; a++) for (let b = a + Math.max(2, k.length); b <= Math.min(name.length, a + k.length + 4); b++) if (fold(norm(name.slice(a, b))) === k) return name.slice(0, a) + s + name.slice(b);
    }
    return name;
  }

  return { find, norm, key: (v) => fold(norm(v)), spell };
}
if (typeof module !== "undefined") module.exports = createOcrMatch;
