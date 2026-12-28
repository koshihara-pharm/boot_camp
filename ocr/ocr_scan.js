// 写真を1枚読む流れ（見本。2026-12-25）: 文字の場所をさがす → 薬の名前がありそうな行から先に読む → 1行読むたびに薬を探して知らせる
// 全部の行を読むと時間がかかるので、次の考えで順番を決める:
//   1. 細長さが足りない四角（「朝」「5日分」など）と、とても長い行（説明の文）は、あとまわし
//   2. まだ薬が1つも見つかっていない間は、紙のまん中あたりの「かたまりの最初の行」を、ちがう列から1つずつ、左はしだけ軽く読む
//      （表の1つの段を横に読むと、どれかが薬の名前の列に当たる）
//   3. 薬が見つかったら、その行と「左はしがそろっている行」のうち、かたまりの最初の行を先に読む（薬の名前は、たてにそろって並ぶ）。
//      続きの行は、上の行を読んで「ふつうの文」でなければ読む（粉薬が1つの箱に2つ並ぶ、名前が2行に分かれる、があるため）。
//      かたまりの最初ではない行で薬が見つかったら、一覧のような紙（お薬手帳のシールなど）と見て、そろった行と、字下げの近い行を全部読む
//   4. そこまで読んだら「読み終わり」と知らせる（settled）。残りの行は、そのあと静かに読んで、見つかれば足す
// 読む道具（ocr）が、いくつかの行を同時に読めるとき（ocr.lanes）は、あいた所から次の行を読ませる（1行ずつ、流れ作業）。
// 写真が横向き・逆さまでも読めるように、最初に読んだ行の「自信」で、文字の向きを確かめる。
// いちど画面に出した薬を、あとで引っこめない: 名前のとちゅうまでしか読んでいない行と、すぐ下に続きがあるかもしれない行は、確かめてから出す。
// ブラウザ（try_ocr.html）と、手元の試し（node）の両方で、同じものを使う。写真も文字も、どこにも送らない。
(function (root) {
  "use strict";
  const REC_H = 48, PRI = 240, SPEC = 239;
  const names = typeof module !== "undefined" ? require("./ocr_names.js") : root.ocrNames; // 読めた行から、薬の名前の一覧を作る（2026-12-28）

  function createPlanner(boxes, skew, opt) {
    opt = opt || {};
    const MIN_ASPECT = opt.minAspect || 2.4, MAX_ASPECT = opt.maxAspect || 22, TOL = opt.tol || 0.9;
    const TINY = opt.tiny === undefined ? 1.8 : opt.tiny; // これより細長くない四角（「朝」「1g」など）は、薬の名前が入らないので読まない
    const cs = Math.cos(skew || 0), sn = Math.sin(skew || 0);
    // 紙のかたむきを直した場所で考える（u: 横、v: たて）
    const it = boxes.map((b, i) => {
      const u = b.cx * cs + b.cy * sn, v = b.cy * cs - b.cx * sn, asp = b.w / b.h;
      return { i, u0: u - b.w / 2, u1: u + b.w / 2, v, top: v - b.h / 2, bot: v + b.h / 2, h: b.h, asp, main: asp >= MIN_ASPECT && asp <= MAX_ASPECT, long: asp > MAX_ASPECT, read: asp < TINY, cut: false, above: null, up: null, gap: 9, first: true, stop: false, sc: 0 };
    });
    // 左はしがそろっているか（写真のゆがみの分だけ、はなれた行ほど、ゆるく見る）
    const sameCol = (x, h) => Math.abs(x.u0 - h.u0) <= TOL * h.h + 0.05 * Math.abs(x.v - h.v);
    // 上の行との間: すぐ上にある、横の位置が重なる行の下はしから、この行の上はしまで（行の高さを1として）
    for (const a of it) {
      let best = null;
      for (const p of it) {
        if (p === a || p.v >= a.v) continue;
        const ov = Math.min(a.u1, p.u1) - Math.max(a.u0, p.u0);
        if (ov < 0.3 * Math.min(a.u1 - a.u0, p.u1 - p.u0)) continue;
        if (!best || p.bot > best.bot) best = p;
      }
      if (best) { a.above = best; a.gap = (a.top - best.bot) / a.h; }
    }
    // かたまりの最初の行か: 同じ列の「ふつうの行の間」（小さいほうから4分の1の所）より、はっきり間があいている
    for (const a of it) {
      const gs = [];
      for (const p of it) if (p.main && p.gap < 9 && sameCol(p, a)) gs.push(p.gap);
      gs.sort((x, y) => x - y);
      const base = gs.length >= 3 ? gs[gs.length >> 2] : null;
      a.first = a.gap >= 0.9 || (base === null ? a.gap > 0.05 : a.gap >= base + 0.25 || (base >= 0.35 && a.gap >= base - 0.1));
    }
    // かたまりの続きの行の、すぐ上の行（読む値打ちのある行）。間に短い行（「1.4g」など）が1つあってもよい。字下げが少しちがってもよい
    for (const a of it) {
      if (!a.main || a.first) continue;
      let best = null;
      for (const p of it) {
        if (p === a || !p.main || p.v >= a.v || a.top - p.bot > 2.2 * a.h || Math.abs(a.u0 - p.u0) > 2.5 * a.h) continue;
        if (!best || p.v > best.v) best = p;
      }
      a.up = best;
    }
    const vs = it.filter((x) => x.main).map((x) => x.v);
    const vmid = vs.length ? (Math.min.apply(null, vs) + Math.max.apply(null, vs)) / 2 : 0, vspan = vs.length ? Math.max(1, Math.max.apply(null, vs) - Math.min.apply(null, vs)) : 1;
    // 薬が見つかる前に、どの行から読むかの手がかり（世の中の見本で、お薬手帳のシールの形の紙が遠回りになったので足した。2026-12-25）:
    //   薬の名前は、左のほうの列にある（leftW）。短すぎる字（「7日分」など）は後（shortP）、ある程度長い行は先（longB）。
    //   いちばん上の行（上に何もない行。「薬品名・用法」のような見出しが多い）は、「かたまりの最初」と数えない（topFirst）。
    //   同じ段の右に、量の字（「0.4g」など）がある行は先（rowQ）。同じ列で読んで外れた行があるほど、その列は後（triedP）
    const us = it.filter((x) => x.main).map((x) => x.u0), umin = us.length ? Math.min.apply(null, us) : 0, uspan = us.length ? Math.max(1, Math.max.apply(null, us) - umin) : 1;
    const hs = it.filter((x) => x.main).map((x) => x.h).sort((a, b) => a - b), hmed = hs.length ? hs[hs.length >> 1] : 1;
    const LEFT = opt.leftW === undefined ? 30 : opt.leftW, BIG = opt.bigW || 0, FIRSTW = opt.firstW === undefined ? 60 : opt.firstW, FARW = opt.farW === undefined ? 60 : opt.farW;
    const SHORTP = opt.shortP === undefined ? 100 : opt.shortP, SHORTA = opt.shortA || 3.5, LONGB = opt.longB === undefined ? 20 : opt.longB, LONGA = opt.longA || 5, TRIEDP = opt.triedP === undefined ? 30 : opt.triedP;
    const ROWQ = opt.rowQ === undefined ? 60 : opt.rowQ, TOPFIRST = opt.topFirst === true;
    // 同じ段の右に、短い字（「0.4g」「1包」など、量の列）がある行。一覧の形の紙（お薬手帳のシールなど）では、薬の名前の行に多い
    for (const a of it) a.rowq = a.main && it.some((b) => b !== a && b.asp < SHORTA && b.u0 > a.u1 && Math.abs(b.v - a.v) <= 0.5 * a.h);
    const hits = [], tried = []; // tried: 薬が見つかる前に読んだ行（同じ列ばかり読まないため）
    let loose = false; // かたまりの最初ではない行で薬が見つかった → 一覧のような紙なので、そろった行と、字下げの近い行を全部読む
    function score(x) {
      if (x.cut) return -200; // 左はしだけ読んだ行の読み直しは、いちばん後
      if (!x.main) return x.asp < MIN_ASPECT ? -100 + x.asp : -50 - x.asp / 100; // あとまわし（長い文が先、短い字が最後）
      const far = Math.abs(x.v - vmid) / vspan; // 紙のまん中からの遠さ（0〜0.5）
      if (!hits.length) return 40 + (x.first && (TOPFIRST || x.above) ? FIRSTW : 0) + (x.rowq ? ROWQ : 0) - FARW * far - LEFT * ((x.u0 - umin) / uspan) + BIG * Math.max(0, Math.min(1, (x.h / hmed - 1) / 0.3)) - (x.asp < SHORTA ? SHORTP : 0) + (x.asp >= LONGA ? LONGB : 0);
      let al = false, wide = false, nb = false, same = false, near = 9;
      for (const h of hits) {
        const dv = Math.abs(x.v - h.v) / vspan;
        if (sameCol(x, h)) { al = true; near = Math.min(near, dv); }
        else if (loose && Math.abs(x.u0 - h.u0) <= 3.5 * h.h) { wide = true; near = Math.min(near, dv); }
        if (x.up === h || h.up === x) { nb = true; near = Math.min(near, dv); } // 薬の行の、すぐ上・すぐ下
        const r = x.h / h.h; if (r > 0.84 && r < 1.19) same = true;
      }
      if (al && (x.first || loose)) return 300 + 40 * Math.max(-0.5, Math.min(1.5, x.gap)) + (same ? 25 : 0) - 10 * near;
      if (wide) return 270 - 10 * near;
      if (al || nb) {
        if (x.up && x.up.done && x.up.stop && !nb) return 200 + (same ? 15 : 0) - 10 * near; // 上の行が、ふつうの文だった → 急がない
        if (x.up && !x.up.done && !nb && hits.some((h) => sameCol(x.up, h))) return SPEC; // 上の行を読んでから決める
        return 250 - 10 * near;
      }
      return (x.first ? 100 : 40) + (same ? 15 : 0) - 60 * far;
    }
    return {
      items: it,
      hasHits: () => hits.length > 0,
      isLoose: () => loose,
      left: () => it.filter((x) => !x.read).length,
      // 薬の名前がありそうな行を、全部読みはじめたか
      settled: () => hits.length > 0 && !it.some((x) => !x.read && score(x) >= PRI),
      scoreOf: (i) => score(it[i]),
      // 次に読む行を1つ（「読みはじめた」としるしをつけて返す。なければ -1）
      //   explore: 薬が見つかる前。ちがう列から ／ names: 薬の名前がありそうな行 ／ spec: 上の行の結果待ちの行（手があいているとき、先に読む） ／ wide: 残りを順に ／ rest: 残りを、名前がありそうな順に
      take(mode) {
        const rest = it.filter((x) => !x.read);
        if (!rest.length) return -1;
        for (const x of rest) x.sc = score(x);
        let best = null;
        if (mode === "wide") {
          const cls = (x) => (x.cut ? 2 : x.main ? 0 : 1);
          for (const x of rest) if (!best || cls(x) < cls(best) || (cls(x) === cls(best) && x.asp < best.asp)) best = x;
        } else {
          const better = (x) => !best || x.sc > best.sc || (x.sc === best.sc && x.v < best.v);
          if (mode === "explore") {
            // まだ見つかっていない間は、同じ列の行ばかり読まない
            if (TRIEDP > 0) {
              // 同じ列で、もう読んだ行があるほど、後にする（その列の見出しを読んだだけで、列ごと後まわしにしない）
              let bs = 0;
              for (const x of rest) { const sc = x.sc - (x.main ? TRIEDP * tried.filter((p) => sameCol(x, p)).length : 0); if (!best || sc > bs || (sc === bs && x.v < best.v)) { best = x; bs = sc; } }
            } else {
              for (const x of rest) if (!(x.main && tried.some((p) => sameCol(x, p))) && better(x)) best = x;
              if (!best) for (const x of rest) if (better(x)) best = x;
            }
            if (best && best.main) tried.push(best);
          } else if (mode === "rest") {
            // 残りを、薬の名前がありそうな順に（かたまりの最初の行、紙のまん中、左の列から）
            for (const x of rest) if (better(x)) best = x;
          } else {
            const min = mode === "spec" ? SPEC : PRI;
            for (const x of rest) if (x.sc >= min && better(x)) best = x;
          }
        }
        if (!best) return -1;
        best.read = true;
        return best.i;
      },
      // i 番の行は、順番とは別に読む（読みはじめたと、しるしをつける）
      claim(i) { if (it[i]) it[i].read = true; },
      // i 番の行を読んだ結果。hit: 薬が見つかった。stop: ふつうの文だった（このかたまりの続きは、急いで読まなくてよい）
      // cue: サイトの薬は見つからないが、薬の名前の行だと分かった（「…錠10mg」など）。薬の名前の列の目印として、hit と同じに使う
      mark(i, r) {
        const x = it[i]; if (!x) return;
        x.done = true;
        if (r.stop) x.stop = true;
        if (r.hit) x.cue = false; else if (r.cue && hits.indexOf(x) < 0) x.cue = true;
        if ((r.hit || r.cue) && hits.indexOf(x) < 0) { hits.push(x); if (!x.first) loose = true; }
      },
      // 薬の名前の列にあるのに、薬が見つからなかった行（読みまちがいかもしれないので、もう一度、ちがう読み方で読む）
      suspects() {
        return it.filter((x) => x.done && x.asp >= TINY && !x.cut && x.main && (hits.indexOf(x) < 0 || x.cue) && !x.stop && hits.some((h) => sameCol(x, h))).map((x) => x.i);
      },
      // i 番の行は、左はしだけ読んだ。最後に、全部を読み直す
      requeue(i) { const x = it[i]; if (x && !x.cut) { x.cut = true; x.read = false; } },
    };
  }

  // p が、b のすぐ下の、左はしがそろった行か
  function isBelow(p, b, skew) {
    const cs = Math.cos(skew || 0), sn = Math.sin(skew || 0);
    const u = (q) => q.cx * cs + q.cy * sn - q.w / 2, v = (q) => q.cy * cs - q.cx * sn;
    return v(p) > v(b) && v(p) - v(b) <= 1.9 * b.h && Math.abs(u(p) - u(b)) <= 1.2 * b.h;
  }
  // 行ごとに、「すぐ下の行」の番号（なければ -1）
  function belowIndex(boxes, skew) {
    const cs = Math.cos(skew || 0), sn = Math.sin(skew || 0), v = boxes.map((q) => q.cy * cs - q.cx * sn);
    return boxes.map((b, i) => { let best = -1; boxes.forEach((p, j) => { if (j !== i && isBelow(p, b, skew) && (best < 0 || v[j] < v[best])) best = j; }); return best; });
  }
  // 2行に分かれた名前のために、「すぐ下の行」とつないだ文字を作る（「メイア」＋「クトMS小児用」）
  // lines: [{ text, box, cut }]。返すのは、つないだ文字の並び。
  // 左はしだけ読んだ行（cut）は、上の行としては使わない（とちゅうで切れた文字に、下の行の頭をつなぐと、別の薬に見えることがある）
  function joinWrapped(lines, skew) {
    const cs = Math.cos(skew || 0), sn = Math.sin(skew || 0), out = [];
    const g = lines.map((l) => { const b = l.box, u = b.cx * cs + b.cy * sn, v = b.cy * cs - b.cx * sn; return { t: l.text, u0: u - b.w / 2, v, h: b.h, cut: !!l.cut }; });
    for (const a of g) {
      if (a.cut) continue;
      let best = null;
      for (const p of g) {
        if (p === a || p.v <= a.v || p.v - a.v > 1.9 * a.h) continue;
        if (Math.abs(p.u0 - a.u0) > 1.2 * a.h) continue; // 左はしがそろっている、すぐ下の行
        if (!best || p.v < best.v) best = p;
      }
      if (best) out.push(a.t + best.t);
    }
    return out;
  }
  // 四角の左はしだけ（読むときの幅で cap まで）を取り出す。長い行を軽く読むため
  function leftPart(b, cap) {
    const full = (REC_H * b.w) / b.h;
    if (full <= cap) return b;
    const w2 = (cap * b.h) / REC_H, d = (b.w - w2) / 2;
    return { cx: b.cx - d * Math.cos(b.angle), cy: b.cy - d * Math.sin(b.angle), w: w2, h: b.h, angle: b.angle, score: b.score };
  }
  // ひらがなの割合（ふつうの文かどうかの目安）と、カタカナ・英字の数
  function hira(t) { let n = 0; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); if (c >= 0x3041 && c <= 0x3096) n++; } return t.length ? n / t.length : 0; }
  function kana(t) { let n = 0; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); if ((c >= 0x30a1 && c <= 0x30fa) || (c >= 0xff66 && c <= 0xff9d) || (c >= 0x41 && c <= 0x5a)) n++; } return n; }
  // サイトにない薬でも「薬の名前の行」だと分かる字（2026-12-26。スマホで、錠剤だけの説明書が「先に進まない」ほど遅かった）:
  //   カタカナの名前 ＋ 形の言葉（錠・カプセル・テープなど）＋ すぐ後ろに数字（「アルマール錠10」「タケプロンカプセル15」）。または「配合錠」「エキス顆粒」
  // こういう行が1つ読めれば、薬の名前の列が分かる。その列だけ読めば、粉薬があるかないかを、早く知らせられる（前は、全部の行を読んでいた）。
  // 形の言葉のすぐ後ろに数字がないもの（「フィルムコート錠 白色」「1回1錠」）は、薬の名前ではないので当てない
  const CUE1 = /[ァ-ヶー]{2,}\S{0,12}?(?:錠|カ[プブフ]セル|細粒|顆粒|微粒|散|ドライシロップ|シロップ|DS|内用液|軟膏|クリーム|ローション|テープ|点眼液|点鼻液|坐剤|ゲル|OD)(?:乳?幼児用|小児用)?\D?\d/;
  const CUE2 = /(?:配合|エキス)(?:錠|散|顆粒|細粒|シロップ|カ[プブフ]セル|内用)/;
  // よくある読みまちがい（锭 → 錠、星10 → 錠10 など）は、直してから見る（2026-12-28。ユーザーの写真で、5つのうち2つが目印にならなかった）
  function nameCue(t) { const s = names.tidy(t).replace(/\s+/g, ""); return s.length >= 5 && s.length <= 40 && hira(s) < 0.25 && (CUE1.test(s) || CUE2.test(s)); }
  // 読めた行の「自信」の平均（文字が少ない行は、軽く数える）
  function trust(a) { let s = 0; for (const g of a) s += g.score * Math.min(1, g.text.length / 3); return a.length ? s / a.length : 0; }

  // o: { ocr（ppocr_core や、その仲間）, match（ocr_match）, speller（読み取った名前の、つづりを直すしくみ。ocr_names.js の createSpeller。なくてもよい）, now（時計。なければ Date.now） }
  //   ocr.detect(img, opt) → { boxes, skew, vertical } ／ ocr.recognize(img, [四角], { batch, maxW, stretch }) → [{ text, score }]
  //   ocr.lanes: 同時に読める行の数（なければ 1） ／ ocr.waitAny(約束の並び) → 先に終わったものの番号（なければ Promise.race）
  // scan(img, opt, onUpdate): onUpdate({ found, names, phase, read, total, ms, settled, cues }) が、1行読むたびに呼ばれる。true を返すと、そこでやめる
  //   names: 読み取った薬の名前の一覧（紙の上から順。サイトにない薬も入る。ocr_names.js）
  //   cues: サイトにない薬の名前の行（「…錠10mg」など）を読んだ数。薬が1つも見つからないまま settled になるのは、この行で名前の列が分かったとき
  //   phase: "det"（場所が分かった）→ "explore" → "names" → "settled"（名前の行を読み終わった）→ "tail" → 終わり。見つからないときは "sweep"
  // opt: { det, plan, lanes, exploreLines, exploreW, namesW, chainW, fullW, longW, nameLike, second（読み直しのときの横ののばし。0 でしない）, secondMax, tail（false で settled でやめる） }
  function createScanner(o) {
    const ocr = o.ocr, match = o.match, now = o.now || (() => Date.now());
    async function scan(img, opt, onUpdate) {
      opt = opt || {};
      const t0 = now(), FULL = opt.fullW || 1280, LONG = opt.longW || 768;
      const K = Math.max(1, opt.lanes || ocr.lanes || 1), EXPLORE = opt.exploreLines || 12;
      const waitAny = ocr.waitAny || ((ps) => Promise.race(ps.map((p, i) => p.then(() => i))));
      let d = await ocr.detect(img, opt.det);
      const msDet = now() - t0, detMs = d.ms || null;
      let planner = createPlanner(d.boxes, d.skew, opt.plan), below = belowIndex(d.boxes, d.skew);
      let lines = new Array(d.boxes.length).fill(null);
      const extra = [];
      let found = { sure: [], maybe: [], preparing: [] }, msFirst = null, msSettled = null, stopped = false, calls = 0, tries = 0, msRec = 0, cues = 0;
      let turned = d.vertical ? null : false; // 逆さまだったか（null は、まだ分からない）
      const memo = new Map(), picker = names.createNamePicker(match, o.speller), again = {}; // again: 横にのばして読み直した文字（行の番号ごと）
      let list = [], listOld = true; // 読み取った薬の名前の一覧。変わるかもしれないときだけ、作り直す
      const status = (t) => {
        let s = memo.get(t);
        if (!s) { const f = match.find(t); s = { hit: f.sure.length + f.maybe.length + f.preparing.length > 0, complete: f.sure.some((h) => h.form === 1), sure: f.sure.map((h) => h.i), all: [...f.sure, ...f.maybe].map((h) => h.i) }; memo.set(t, s); }
        return s;
      };
      const flying = [], front = []; // flying: 読んでいる途中の行 ／ front: 順番を飛ばして、先に読む行（読み直しなど）
      const pendingFull = new Set(); // 左はしだけ読んだ行のうち、すぐ全部を読み直すもの（読み直しが終わるまで、画面に出さない）
      const waitBelow = new Map(); // 薬が見つかったが、形の言葉（細粒など）がない行 → すぐ下の行（そこを読むまで、画面に出さない）
      const busy = (j) => flying.some((f) => f.i === j && f.kind !== "stretch") || front.some((f) => f.i === j);
      const hidden = (i) => pendingFull.has(i) || (waitBelow.has(i) && lines[waitBelow.get(i)] === null && busy(waitBelow.get(i)));
      const find = () => { const ls = []; lines.forEach((l, i) => { if (l && !hidden(i)) ls.push(l); }); return match.find(ls.map((l) => l.text).concat(joinWrapped(ls, d.skew), extra).join("\n")); };
      const count = () => { let n = 0; for (const l of lines) if (l) n++; return n; };
      // 画面に知らせる薬。名前の行を読み終わる（settled）までは、粉の形の言葉（細粒など）まで読めた薬だけを出す。
      // 形が読めていない薬は、待つ: 「記号」の欄の短い名前（クラリスロ200…）や、薬の写真の中の字から先に当たることがあり、
      // あとで名前の行に「…錠」と読めると、粉薬ではないので消える。先に出すと、ちがう薬が一瞬出て消える（2026-12-26。世の中の見本の2回目で見つけた）
      const view = () => (msSettled !== null || opt.holdLoose === 0 ? found : { sure: found.sure.filter((h) => h.form === 1), maybe: found.maybe.filter((h) => !!h.after), preparing: found.preparing });
      const nameList = () => { if (listOld) { listOld = false; list = picker.pick({ lines: lines.map((l, i) => (l && !hidden(i) ? l : null)), below, skew: d.skew, again, found: view(), early: msSettled === null }); } return list; };
      const shownAny = () => { const v = view(); return v.sure.length + v.maybe.length + v.preparing.length > 0; };
      const emit = async (phase) => !!onUpdate && (await onUpdate({ found: view(), names: nameList(), phase, read: count(), total: d.boxes.length, ms: now() - t0, settled: msSettled !== null, cues })) === true;
      const any = () => found.sure.length + found.maybe.length + found.preparing.length > 0;
      const start = (part, stretch) => { calls++; return ocr.recognize(img, [part], { batch: 1, maxW: FULL, stretch }); };
      // 読む幅: さがす間は左はしだけ。残りを読むときは、ふつうの行は全部、とても長い行（説明の文）は左はしだけ。
      // かたまりの続きの行は、ふつうの文かどうかが分かればよいので、左はしだけ軽く読む（chainW）
      const job = (i, st) => {
        const x = planner.items[i], wide = st === "tail" || st === "sweep", box = d.boxes[i];
        const cap = x.cut ? FULL : wide ? (x.long ? LONG : FULL) : st === "names" ? (x.first || planner.isLoose() ? opt.namesW || 640 : opt.chainW || 384) : opt.exploreW || 320;
        return { kind: "line", i, st, box, part: leftPart(box, cap), pre: msSettled === null };
      };
      const launch = (j) => { j.t = now(); j.p = start(j.part, j.stretch); flying.push(j); };
      let sus = [];
      const nextJob = () => {
        if (front.length) return front.shift();
        if (msSettled === null) {
          if (planner.hasHits()) {
            let i = planner.take("names");
            if (i >= 0) return job(i, "names");
            // 手があいている: 上の行の結果待ちの行を、先に読んでおく
            if (flying.some(needed) && (i = planner.take("spec")) >= 0) return Object.assign(job(i, "names"), { spec: true });
            return null;
          }
          // explore: 薬の名前の列をさがす（左はしを軽く読む）。何行か読んでも見つからなければ sweep: 残りを全部読む
          if (tries >= EXPLORE) { const i = planner.take(opt.cue === 0 ? "wide" : "rest"); return i < 0 ? null : job(i, "sweep"); }
          const i = planner.take("explore");
          if (i < 0) return null;
          tries++;
          return job(i, "explore");
        }
        // 読み終わりの後: 薬の名前の列で当たらなかった行（カタカナや英字のある行）を、横に少しのばして、もう一度読む（半角カナは、のばすと読めることがある）
        if (sus.length) { const i = sus.shift(); return { kind: "stretch", i, st: "tail", box: d.boxes[i], part: leftPart(d.boxes[i], FULL), stretch: opt.second || 1.3 }; }
        if (opt.tail === false) return null;
        let i = planner.take("names");
        if (i < 0) i = planner.take(any() || opt.cue === 0 ? "wide" : "rest"); // 薬がまだ1つもないときは、名前がありそうな行から
        return i < 0 ? null : job(i, "tail");
      };
      // 読み終わりと言う前に、結果を待つ仕事か
      function needed(f) { return !!f.pre && f.kind !== "stretch" && (f.kind === "full" || !!f.below || (!f.spec && planner.scoreOf(f.i) >= PRI)); }
      // 1行読めた。画面に出す薬が変わるかもしれないときは true
      const handle = (j, g) => {
        msRec += now() - j.t;
        const i = j.i, box = d.boxes[i];
        listOld = true;
        if (j.kind === "stretch") {
          extra.push(g.text); again[i] = g.text;
          if (below[i] >= 0 && lines[below[i]]) extra.push(g.text + lines[below[i]].text);
          return true;
        }
        g.box = box; g.cut = j.part !== box; // cut: 左はしだけ読んだ（文字が、とちゅうで切れているかもしれない）
        // 左はしだけで、はっきり読めていた薬が、行の全部を読み直すと「もしかして」に下がることがある（「メプチン」→「メチン」。読む幅がちがうと、答えも少しちがう）。
        // 2回とも同じ薬を指しているときだけ、はっきり読めたほうの字を残す。ちがう薬になったときや、当たらなくなったときは、全部を読んだほうを使う（2026-12-28）
        if (lines[i]) { const a = status(lines[i].text), b = status(g.text); if (!b.sure.length && b.all.length && b.all.every((k) => a.sure.includes(k))) { g.text = lines[i].text; g.score = lines[i].score; g.cut = lines[i].cut; } }
        lines[i] = g;
        const x = planner.items[i], s = status(g.text);
        // サイトにない薬の名前の行（「…錠10mg」など）。薬の名前の列の目印にする（opt.cue === 0 で、しない）
        const cue = !s.hit && opt.cue !== 0 && nameCue(g.text);
        let dirty = s.hit || j.kind === "full" || !!j.below || any();
        if (j.kind === "full") pendingFull.delete(i);
        else if (j.part !== box) {
          // 左はしだけ読んだ行: 薬が見つかって、形（細粒など）まで読めていなければ、すぐ全部を読み直す。
          // 薬は見つからないが、カタカナが続いている（長い名前の薬かもしれない）ときも、すぐ読み直す。ほかは、最後に読み直す
          const nameLike = !s.hit && !cue && opt.nameLike !== 0 && kana(g.text) >= (opt.nameLike || 5) && hira(g.text) < 0.15;
          if (((s.hit && !s.complete) || nameLike) && !x.cut) { pendingFull.add(i); front.push({ kind: "full", i, st: j.st, box, part: leftPart(box, x.long ? LONG : FULL), pre: msSettled === null }); }
          else if (j.st !== "tail" && j.st !== "sweep") planner.requeue(i);
        }
        planner.mark(i, { hit: s.hit, cue, stop: !s.hit && hira(g.text) >= 0.4 });
        if (cue) cues++;
        // 2行に分かれた名前（上の行・下の行とつなぐと、薬が見つかる）
        const pair = (a, b) => { if (a < 0 || b < 0 || !lines[a] || !lines[b] || lines[a].cut) return; if (!status(lines[a].text).hit && !status(lines[b].text).hit && status(lines[a].text + lines[b].text).hit) { dirty = true; planner.mark(a, { hit: true }); planner.mark(b, { hit: true }); } };
        pair(i, below[i]);
        for (let a = 0; a < below.length; a++) if (below[a] === i) pair(a, i);
        // 薬が見つかったが、形の言葉まで読めていない: すぐ下の行に、続き（「…錠」など）があるかもしれない。下の行を先に読んで、それまで画面に出さない
        if (s.hit && !s.complete && !pendingFull.has(i)) {
          const b = below[i];
          if (b >= 0 && lines[b] === null) {
            if (!busy(b)) { planner.claim(b); front.push({ kind: "line", i: b, st: "names", box: d.boxes[b], part: leftPart(d.boxes[b], FULL), pre: msSettled === null, below: true }); }
            waitBelow.set(i, b);
          }
        }
        return dirty;
      };
      // parts を、同時に読める数ずつ読む（結果は parts の順）
      const readAll = async (parts) => {
        const out = new Array(parts.length), run = [];
        let k = 0;
        while (k < parts.length || run.length) {
          while (run.length < K && k < parts.length) { const idx = k++; run.push({ idx, a: now(), p: start(parts[idx]) }); }
          const w = await waitAny(run.map((r) => r.p)), r = run.splice(w, 1)[0];
          out[r.idx] = (await r.p)[0]; msRec += now() - r.a;
        }
        return out;
      };
      if (await emit("det")) stopped = true;
      // 最初の何行か。文字の向きも確かめる: 「自信」が低いとき（と、行がたてに写っているとき）は、逆さまにしても読んでみて、良いほうを取る
      for (let pass = 0; pass < 2 && !stopped; pass++) {
        const first = [];
        for (let n = Math.max(2, K); n > 0; n--) { const i = planner.take("explore"); if (i < 0) break; tries++; first.push(job(i, "explore")); }
        if (!first.length) break;
        const got = await readAll(first.map((f) => f.part));
        if (pass === 0 && (turned === null || trust(got) < 0.75)) {
          const flip = (b) => Object.assign({}, b, { angle: b.angle + Math.PI });
          const got2 = await readAll(first.map((f) => flip(f.part)));
          if (trust(got2) > trust(got) + 0.05) {
            // 逆さまだった。向きを直して、最初から読み直す
            d = { boxes: d.boxes.map(flip), skew: d.skew + Math.PI, vertical: d.vertical };
            planner = createPlanner(d.boxes, d.skew, opt.plan); below = belowIndex(d.boxes, d.skew); tries = 0; turned = true;
            continue;
          }
        }
        if (turned === null) turned = false;
        let dirty = false;
        first.forEach((f, k) => { f.t = now(); if (handle(f, got[k])) dirty = true; });
        if (dirty) found = find();
        if (msFirst === null && shownAny()) msFirst = now() - t0;
        if (await emit("explore")) stopped = true;
        break;
      }
      // 流れ作業: 手のあいた所から、次の行を読ませる。1行読めるたびに、薬を探して知らせる
      while (!stopped) {
        while (flying.length < K) { const j = nextJob(); if (!j) break; launch(j); }
        if (msSettled === null && planner.hasHits() && planner.settled() && !front.length && !flying.some(needed)) {
          msSettled = now() - t0; listOld = true;
          if (msFirst === null && any()) msFirst = msSettled; // 待っていた薬は、ここで出る
          if ((await emit("settled")) || opt.tail === false) { stopped = true; break; }
          sus = opt.second === 0 ? [] : planner.suspects().filter((i) => lines[i] && lines[i].text.length >= 3 && kana(lines[i].text) >= 2 && hira(lines[i].text) < 0.3).slice(0, opt.secondMax || 8);
          continue;
        }
        if (!flying.length) break;
        const w = await waitAny(flying.map((f) => f.p)), j = flying.splice(w, 1)[0];
        const dirty = handle(j, (await j.p)[0]);
        if (dirty) found = find();
        if (msFirst === null && shownAny()) msFirst = now() - t0;
        if (await emit(j.st)) { stopped = true; break; }
      }
      return { found, names: picker.pick({ lines, below, skew: d.skew, again, found }), lines: lines.filter(Boolean), extra, boxes: d.boxes, skew: d.skew, vertical: !!d.vertical, turned: turned === true, msDet, detMs, msFirst, msSettled, ms: now() - t0, msRec, stopped, calls, lanes: K, cues };
    }
    return { scan };
  }

  const api = { createPlanner, joinWrapped, createScanner, leftPart, belowIndex, nameCue };
  if (typeof module !== "undefined") module.exports = api; else { root.createPlanner = createPlanner; root.joinWrapped = joinWrapped; root.createScanner = createScanner; }
})(this);
