// 写真の中の文字を読む（PP-OCR のモデルを、端末の中で動かす）。見本。2026-12-24〜25
// ここにあるのは、モデルに入れる前のしたく（絵を数字にする）と、出てきた数字を「文字の場所」と「文字」にもどす所。
// モデルを動かす係（engine）は、いくつあってもよい。2つ以上あるときは、さがす絵を分けて同時にさがし、行も同時に読む（速くなる）。
// 写真も、読んだ文字も、どこにも送らない。ブラウザ（try_ocr.html）と、手元の試し（node）の両方で、同じものを使う。
(function (root) {
  "use strict";
  const REC_H = 48;

  // ---- 1. 文字の場所をさがす ----
  // さがす絵の大きさ（長い辺を limit までに縮める。たて・横は 32 の倍数）
  function detSize(img, limit) {
    const ratio = Math.min(1, limit / Math.max(img.width, img.height));
    return { dw: Math.max(32, Math.round((img.width * ratio) / 32) * 32), dh: Math.max(32, Math.round((img.height * ratio) / 32) * 32) };
  }
  // 絵（RGBA）を小さくしながら、モデルに入れる数字にする（色の順は B, G, R）。
  // rx, ry, rw, rh: さがす絵（dw×dh）の中の、この部分だけを作る（絵を分けてさがすとき）
  function detTensor(img, dw, dh, rx, ry, rw, rh) {
    rx = rx || 0; ry = ry || 0; rw = rw || dw; rh = rh || dh;
    const data = img.data, W = img.width, H = img.height, n = rw * rh, out = new Float32Array(3 * n);
    const sx = W / dw, sy = H / dh;
    for (let y = 0; y < rh; y++) {
      const Y = y + ry, y0 = Math.floor(Y * sy), y1 = Math.max(y0 + 1, Math.min(H, Math.floor((Y + 1) * sy)));
      for (let x = 0; x < rw; x++) {
        const X = x + rx, x0 = Math.floor(X * sx), x1 = Math.max(x0 + 1, Math.min(W, Math.floor((X + 1) * sx)));
        let r = 0, g = 0, b = 0;
        for (let yy = y0; yy < y1; yy++) {
          let p = (yy * W + x0) * 4;
          for (let xx = x0; xx < x1; xx++, p += 4) { r += data[p]; g += data[p + 1]; b += data[p + 2]; }
        }
        const k = 1 / ((y1 - y0) * (x1 - x0) * 255), i = y * rw + x;
        out[i] = (b * k - 0.485) / 0.229; out[n + i] = (g * k - 0.456) / 0.224; out[2 * n + i] = (r * k - 0.406) / 0.225;
      }
    }
    return out;
  }
  // さがす絵を、長い辺の向きに T 個に分ける。となりと少し重ねて（ov）、つなぎ目の行も、どちらかにまるごと入るようにする。
  // 返すのは、分けた絵（x, y, w, h）と、そのうち使う所（c0〜c1。長い辺の向きの場所）
  function tilePlan(dw, dh, T, ov) {
    const vert = dh >= dw, along = vert ? dh : dw;
    if (!(T > 1) || along < 96 * T) return [{ x: 0, y: 0, w: dw, h: dh, c0: 0, c1: along }];
    const tiles = [];
    for (let i = 0; i < T; i++) {
      const c0 = Math.round((along * i) / T), c1 = Math.round((along * (i + 1)) / T);
      const a = Math.max(0, Math.floor((c0 - ov) / 32) * 32), b = Math.min(along, Math.ceil((c1 + ov) / 32) * 32);
      tiles.push(vert ? { x: 0, y: a, w: dw, h: b - a, c0, c1 } : { x: a, y: 0, w: b - a, h: dh, c0, c1 });
    }
    return tiles;
  }
  // 分けてさがした「文字らしさ」の地図を、1枚につなぐ
  function stitch(parts, tiles, dw, dh) {
    const out = new Float32Array(dw * dh), vert = dh >= dw;
    tiles.forEach((t, k) => {
      const p = parts[k];
      if (vert) for (let y = t.c0; y < t.c1; y++) out.set(p.subarray((y - t.y) * t.w, (y - t.y + 1) * t.w), y * dw);
      else for (let y = 0; y < dh; y++) { const row = y * t.w - t.x, o = y * dw; for (let x = t.c0; x < t.c1; x++) out[o + x] = p[row + x]; }
    });
    return out;
  }

  // 「文字らしさ」の地図から、文字の行ごとの四角（かたむきつき）を作る
  function boxesFromProb(prob, W, H, sx, sy, opt) {
    const TH = opt.thresh || 0.3, BOX = opt.boxThresh || 0.6, UNCLIP = opt.unclip || 1.5;
    const seen = new Uint8Array(W * H), list = new Int32Array(W * H), comps = [];
    let end = 0;
    for (let s = 0; s < W * H; s++) {
      if (seen[s] || !(prob[s] > TH)) continue;
      const start = end; list[end++] = s; seen[s] = 1;
      let sumx = 0, sumy = 0, sxx = 0, syy = 0, sxy = 0, sp = 0;
      for (let k = start; k < end; k++) {
        const p = list[k], x = p % W, y = (p - x) / W;
        sumx += x; sumy += y; sxx += x * x; syy += y * y; sxy += x * y; sp += prob[p];
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy; if (yy < 0 || yy >= H) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx; if (xx < 0 || xx >= W) continue;
            const q = yy * W + xx;
            if (!seen[q] && prob[q] > TH) { seen[q] = 1; list[end++] = q; }
          }
        }
      }
      const n = end - start; if (n < 8) continue;
      const mx = sumx / n, my = sumy / n, cxx = sxx / n - mx * mx, cyy = syy / n - my * my, cxy = sxy / n - mx * my;
      const half = Math.hypot((cxx - cyy) / 2, cxy), mean = (cxx + cyy) / 2;
      comps.push({ start, end, n, mx, my, theta: 0.5 * Math.atan2(2 * cxy, cxx - cyy), elong: Math.sqrt((mean + half) / Math.max(mean - half, 0.05)), score: sp / n });
    }
    // 紙のかたむき: 細長い行のかたむきの、まん中の値。
    // 行が、たてに並んで写っているとき（写真が横向きのとき）は、たての向きを「行の向き」として考える（vertical）。
    // どちらが文字の頭かは、ここでは分からない。読んでみて確かめる（ocr_scan.js）
    const longs = comps.filter((c) => c.elong >= 4 && c.n >= 40);
    const nv = longs.filter((c) => Math.abs(c.theta) > Math.PI / 4).length, vertical = nv > longs.length - nv;
    const base = vertical ? Math.PI / 2 : 0;
    const rel = (t) => { let x = t - base; while (x > Math.PI / 2) x -= Math.PI; while (x <= -Math.PI / 2) x += Math.PI; return x; };
    const ths = longs.map((c) => rel(c.theta)).filter((x) => Math.abs(x) < 0.7).sort((a, b) => a - b);
    const sk = ths.length ? ths[ths.length >> 1] : 0, skew = base + sk;
    const out = [], s = (sx + sy) / 2;
    for (const c of comps) {
      if (c.score < BOX) continue;
      let th = skew;
      if (c.elong >= 3) {
        const dth = rel(c.theta) - sk;
        if (Math.abs(dth) > 0.5) continue; // 行の向きと直角の文字（たて書きなど）。薬の名前ではないので読まない
        th = skew + (c.elong >= 6 ? dth : Math.max(-0.12, Math.min(0.12, dth)));
      }
      const cs = Math.cos(th), sn = Math.sin(th);
      let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
      for (let k = c.start; k < c.end; k++) {
        const p = list[k], px = p % W, x = px - c.mx, y = (p - px) / W - c.my;
        const u = x * cs + y * sn, v = y * cs - x * sn;
        if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
      }
      let w = u1 - u0 + 1, h = v1 - v0 + 1;
      if (Math.min(w, h) < 3) continue;
      const d = (w * h * UNCLIP) / (2 * (w + h)), cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      w += 2 * d; h += 2 * d;
      out.push({ cx: (c.mx + cu * cs - cv * sn + 0.5) * sx, cy: (c.my + cu * sn + cv * cs + 0.5) * sy, w: w * s, h: h * s, angle: th, score: c.score });
    }
    return { boxes: out, skew, vertical, dw: W, dh: H };
  }

  // ---- 2. 四角の中の文字を読む ----
  // かたむいた四角を、まっすぐな細長い絵（高さ 48）に切り出して、数字にする
  function cropTensor(img, b, wc, out, off, wpad) {
    const data = img.data, W = img.width, H = img.height, plane = REC_H * wpad;
    const cs = Math.cos(b.angle), sn = Math.sin(b.angle);
    const ss = b.h / REC_H > 1.6 ? 2 : 1, inv = 1 / (ss * ss * 127.5); // 大きく縮めるときは、4点の平均を取る
    for (let v = 0; v < REC_H; v++) {
      for (let u = 0; u < wc; u++) {
        let r = 0, g = 0, bl = 0;
        for (let a = 0; a < ss; a++) for (let c = 0; c < ss; c++) {
          const fu = ((u + (c + 0.5) / ss) / wc - 0.5) * b.w, fv = ((v + (a + 0.5) / ss) / REC_H - 0.5) * b.h;
          let x = b.cx + fu * cs - fv * sn - 0.5, y = b.cy + fu * sn + fv * cs - 0.5;
          if (x < 0) x = 0; else if (x > W - 1.001) x = W - 1.001;
          if (y < 0) y = 0; else if (y > H - 1.001) y = H - 1.001;
          const x0 = x | 0, y0 = y | 0, ax = x - x0, ay = y - y0, p = (y0 * W + x0) * 4, q = p + W * 4;
          const w00 = (1 - ax) * (1 - ay), w10 = ax * (1 - ay), w01 = (1 - ax) * ay, w11 = ax * ay;
          r += data[p] * w00 + data[p + 4] * w10 + data[q] * w01 + data[q + 4] * w11;
          g += data[p + 1] * w00 + data[p + 5] * w10 + data[q + 1] * w01 + data[q + 5] * w11;
          bl += data[p + 2] * w00 + data[p + 6] * w10 + data[q + 2] * w01 + data[q + 6] * w11;
        }
        const i = off + v * wpad + u;
        out[i] = bl * inv - 1; out[i + plane] = g * inv - 1; out[i + 2 * plane] = r * inv - 1;
      }
    }
  }
  const widthOf = (b, maxW, k) => Math.max(REC_H, Math.min(maxW, Math.ceil(((k || 1) * REC_H * b.w) / b.h)));
  // いくつかの四角を、1つのまとまり（同じ幅にそろえた数字）にする
  function cropBatch(img, boxes, maxW, stretch) {
    const ws = boxes.map((b) => widthOf(b, maxW, stretch)), wpad = Math.max.apply(null, ws);
    const buf = new Float32Array(boxes.length * 3 * REC_H * wpad);
    boxes.forEach((b, k) => cropTensor(img, b, ws[k], buf, k * 3 * REC_H * wpad, wpad));
    return { buf, n: boxes.length, wpad };
  }
  // モデルの答え（場所ごとの、文字の「らしさ」）を、文字にもどす
  function decode(d, T, C, n, dict) {
    const got = [];
    for (let k = 0; k < n; k++) {
      let text = "", last = 0, sum = 0, cnt = 0;
      for (let tt = 0; tt < T; tt++) {
        const base = (k * T + tt) * C;
        let bi = 0, bv = d[base];
        for (let c = 1; c < C; c++) { const v = d[base + c]; if (v > bv) { bv = v; bi = c; } }
        if (bi !== 0 && bi !== last) { text += dict[bi] || ""; sum += bv; cnt++; }
        last = bi;
      }
      got.push({ text, score: cnt ? sum / cnt : 0 });
    }
    return got;
  }

  // ---- モデルを動かす係（engine） ----
  // o.ort: onnxruntime、o.det / o.rec: 読みこんだモデル、o.dict: 文字の並び（0番は「なし」）
  //   det(数字, 横, たて) → 「文字らしさ」の地図 ／ rec(数字, 行の数, 幅) → [{ text, score }]
  function createEngine(o) {
    const ort = o.ort, det = o.det, rec = o.rec, dict = o.dict;
    return {
      det: async (t, w, h) => (await det.run({ [det.inputNames[0]]: new ort.Tensor("float32", t, [1, 3, h, w]) }))[det.outputNames[0]].data,
      rec: async (buf, n, w) => { const t = (await rec.run({ [rec.inputNames[0]]: new ort.Tensor("float32", buf, [n, 3, REC_H, w]) }))[rec.outputNames[0]]; return decode(t.data, t.dims[1], t.dims[2], n, dict); },
    };
  }

  // ---- 読む道具 ----
  // o.engines: モデルを動かす係の並び（なければ、o.ort / o.det / o.rec / o.dict から1つ作る）
  function createPPOCR(o) {
    const engines = o.engines || [createEngine(o)], K = engines.length, load = engines.map(() => 0);
    // いちばん手のあいている係に頼む
    const give = (fn) => { let k = 0; for (let i = 1; i < K; i++) if (load[i] < load[k]) k = i; load[k]++; const done = () => { load[k]--; }; const p = fn(engines[k]); p.then(done, done); return p; };

    // 係が2つ以上あるときは、さがす絵を分けて、同時にさがす（opt.tiles で、分ける数を決められる）
    async function detect(img, opt) {
      opt = opt || {};
      const { dw, dh } = detSize(img, opt.limit || 960);
      const tiles = tilePlan(dw, dh, opt.tiles === undefined ? K : opt.tiles, opt.overlap || 64);
      const clock = typeof performance !== "undefined" ? () => performance.now() : () => Date.now(), t0 = clock();
      let tPrep = 0;
      const parts = await Promise.all(tiles.map((t) => { const a = clock(), x = detTensor(img, dw, dh, t.x, t.y, t.w, t.h); tPrep += clock() - a; return give((e) => e.det(x, t.w, t.h)); }));
      const t1 = clock();
      const prob = tiles.length === 1 ? parts[0] : stitch(parts, tiles, dw, dh);
      const out = boxesFromProb(prob, dw, dh, img.width / dw, img.height / dh, opt);
      // かかった時間の内わけ（確かめ用）: prep = 絵を数字にする、run = モデル（prep をふくむ）、post = 地図から四角を作る
      return Object.assign(out, { tiles: tiles.length, ms: { prep: Math.round(tPrep), run: Math.round(t1 - t0), post: Math.round(clock() - t1) } });
    }

    // boxes の順に、batch 個ずつ読む。opt.onBatch(読めた行の並び) が true を返したら、そこでやめる。
    // 同時に何回か呼ばれたら、手のあいている係に分けて読ませる
    async function recognize(img, boxes, opt) {
      opt = opt || {};
      const maxW = opt.maxW || 1280, batch = opt.batch || 6, out = [];
      for (let s = 0; s < boxes.length; s += batch) {
        const g = boxes.slice(s, s + batch), c = cropBatch(img, g, maxW, opt.stretch);
        const got = await give((e) => e.rec(c.buf, c.n, c.wpad));
        got.forEach((x, k) => { x.box = g[k]; });
        out.push.apply(out, got);
        if (opt.onBatch && opt.onBatch(got, out) === true) break;
      }
      return out;
    }

    return { detect, recognize, widthOf, lanes: K, _detTensor: detTensor, _boxesFromProb: boxesFromProb, _cropTensor: cropTensor };
  }
  createPPOCR.engine = createEngine;
  // onnxruntime に、もう組み立ててある wasm（WebAssembly.Module）を使わせる。
  // そのままだと、係ごとに同じもの（約15MB）を組み立て直すので、時間もメモリもむだになる。
  // iPhone のブラウザ（WebKit）は、使いながら計算を速い形に作りかえていく。同じものを分け合うと、その結果も分け合えるはず（iPhone の実物では、まだ確かめていない）
  createPPOCR.useModule = function (ort, mod) {
    const orig = WebAssembly.instantiate;
    WebAssembly.instantiate = function (src, imports) { return src instanceof WebAssembly.Module ? orig.call(WebAssembly, src, imports) : orig.call(WebAssembly, mod, imports).then((instance) => ({ instance, module: mod })); };
    ort.env.wasm.wasmBinary = new ArrayBuffer(8); // 中身は使わない（上で、組み立ててあるものに置きかえる）。これがないと、もう一度取りに行く
  };
  createPPOCR.parts = { detSize, detTensor, tilePlan, stitch, boxesFromProb, cropBatch, decode, widthOf, REC_H };
  if (typeof module !== "undefined") module.exports = createPPOCR; else root.createPPOCR = createPPOCR;
})(this);
