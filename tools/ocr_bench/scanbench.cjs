// 写真を1枚読む流れ（ocr/ocr_scan.js）を、本物のモデルで測る。時間は、このプログラムが使った CPU の時間（ほかの作業に左右されにくい）
// 使い方: node scanbench.cjs <set> '<cfg の JSON>' [メモ]     set: quick / full / all（作りもの）、real…（世の中の見本。IMGDIR で画像の場所を渡す）
//   cfg: { detOpt, work, scan: { … } }   見本のページと同じ形は '{"detOpt":{"limit":960},"work":2400}'
//   LANES=2: 同時に2行読む流れ（当たりと順番の確かめ用。時間は1本ずつの合計）。ONLY=名前: しぼる。LINES=1: 読めた行を出す
//   NAMES=1: 画面に出る「読み取った名前」の一覧（読み終わりのときと、最後）を書く。いちど出て消えた名前も書く
//   TRACE=1: 画面に出る薬が変わるたびに書く（いちど出て消える薬をさがす）。TRACE=2: 読んだ1行ごとに書く。くわしくは README.md
const fs = require("fs"), path = require("path");
const sharp = require("sharp"), ort = require("onnxruntime-web");
const WT = path.join(__dirname, "..", ".."); // リポジトリのいちばん上（data.js、ocr_match.js、ocr/ がある所）
const createPPOCR = require(path.join(WT, "ocr", "ppocr_core.js")), { createScanner } = require(process.env.SCAN ? path.resolve(process.env.SCAN) : path.join(WT, "ocr", "ocr_scan.js"));
const D = new Function(fs.readFileSync(process.env.DATA ? path.resolve(process.env.DATA) : path.join(WT, "data.js"), "utf8") + ";return {DRUGS,PREPARING};")();
const match = require(process.env.MATCH ? path.resolve(process.env.MATCH) : path.join(WT, "ocr_match.js"))(D);
const speller = require(path.join(WT, "ocr", "ocr_names.js")).createSpeller(require(path.join(WT, "ocr", "yakka_names.js")), match.key);
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
(async () => {
  const [setName, cfgJson, memo] = process.argv.slice(2);
  const cfg = cfgJson ? JSON.parse(cfgJson) : {};
  const setDir = path.join(__dirname, setName.startsWith("real") ? "real" : "set");
  // all: quick（8枚）と full（28枚）を合わせた36枚
  const readTruth = (n) => JSON.parse(fs.readFileSync(path.join(setDir, `truth_${n}.json`), "utf8"));
  let truth = setName === "all" && !fs.existsSync(path.join(setDir, "truth_all.json")) ? [...readTruth("quick"), ...readTruth("full")] : readTruth(setName);
  // 当たってほしい薬の番号は、名前から決め直す（data.js に薬が足されて、番号がずれても合うように）
  for (const t of truth) for (const e of t.expect) e.idx = match.find(e.name, { typed: true }).sure.map((h) => h.i);
  if (process.env.ONLY) truth = truth.filter((t) => t.file.includes(process.env.ONLY));
  ort.env.wasm.numThreads = cfg.threads || 1; ort.env.logLevel = "error";
  const M = path.join(WT, "ocr", "models"), so = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
  const det = await ort.InferenceSession.create(fs.readFileSync(path.join(M, (cfg.det || "PP-OCRv6_tiny_det_fp16") + ".onnx")), so);
  const rec = await ort.InferenceSession.create(fs.readFileSync(path.join(M, (cfg.rec || "PP-OCRv6_small_rec_fp16") + ".onnx")), so);
  const dl = fs.readFileSync(path.join(M, (cfg.dict || "ppocrv6_dict") + ".txt"), "utf8").split(/\r?\n/); if (dl[dl.length - 1] === "") dl.pop();
  // LANES=2 などで、同時に読む流れを試す（node では、係は1つを順番に使う。流れと当たりの確かめ用で、時間は当てにならない）
  const LANES = +(process.env.LANES || 1), dict = ["", ...dl, " "], one = createPPOCR.engine({ ort, det, rec, dict });
  let chain = Promise.resolve();
  const serial = (fn) => { const p = chain.then(fn); chain = p.catch(() => {}); return p; };
  const ocr = LANES > 1 ? createPPOCR({ engines: Array.from({ length: LANES }, () => ({ det: (t, w, h) => serial(() => one.det(t, w, h)), rec: (b, n, w) => serial(() => one.rec(b, n, w)) })) }) : createPPOCR({ ort, det, rec, dict });
  // 読む1回ごとの時間を残す
  const calls = [], rec0 = ocr.recognize;
  ocr.recognize = async (img, bs, o) => { const a = cpu(); const r = await rec0(img, bs, o); if (process.env.TRACE === "2") console.log("      読んだ（箱の幅 " + Math.round(bs[0].w) + "、高さ " + Math.round(bs[0].h) + "）: " + (Array.isArray(r) ? r : [r]).map((x) => (x && x.text) || "").join(" ／ ")); calls.push({ n: bs.length, w: Math.max(...bs.map((b) => ocr.widthOf(b, o.maxW))), ms: Math.round(cpu() - a) }); return r; };
  const scanner = createScanner({ ocr, match, speller, now: cpu });
  const detOpt = Object.assign({ limit: 736, thresh: 0.2, boxThresh: 0.4, unclip: 1.4 }, cfg.detOpt);
  const key = (f, want) => [...new Set([...f.sure, ...f.maybe].filter((h) => want.has(h.i)).map((h) => h.i))].sort().join(",");
  const S = { k: 0, nDrug: 0, det: 0, first: 0, all: 0, set: 0, tot: 0, mAll: 0, mSet: 0, none: 0, nNone: 0, N: 0, sure: 0, maybe: 0, sureSet: 0, maybeSet: 0, fpS: 0, fpM: 0, late: 0, gone: 0 };
  // あたため（最初の1回は遅いので、数えない）
  { const w = 320, buf = new Uint8ClampedArray(w * 200 * 4).fill(255); await ocr.detect({ data: buf, width: w, height: 200 }, detOpt); await rec0({ data: buf, width: w, height: 200 }, [{ cx: 160, cy: 100, w: 300, h: 40, angle: 0 }], { batch: 1, maxW: 320 }); }
  for (const t of truth) {
    // ROT=90 などで、写真を回して試す（横向き・逆さまの写真の試し）
    const ROT = +(process.env.ROT || 0), WORK = cfg.work || 2000, file = ROT ? await sharp(path.join(process.env.IMGDIR || setDir, t.file)).rotate(ROT).png().toBuffer() : path.join(process.env.IMGDIR || setDir, t.file);
    const meta = await sharp(file).metadata(), sc = Math.min(1, WORK / Math.max(meta.width, meta.height));
    const { data, info } = await sharp(file).rotate().resize(Math.round(meta.width * sc), Math.round(meta.height * sc), { fit: "fill" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const img = { data, width: info.width, height: info.height };
    const want = new Set(t.expect.flatMap((e) => e.idx)), log = [];
    let atSettled = null, trace_ = ""; const shown = new Map(), nm = (f) => [...f.sure, ...f.maybe].map((h) => h.name + (h.viaGeneric ? "(一般名)" : ""));
    const nameLog = new Map(); let namesSet = null; // 画面に出た名前（行のしるしごと）と、読み終わりのときの一覧
    const r = await scanner.scan(img, Object.assign({ det: detOpt }, cfg.scan), (u) => { for (const n of u.names) nameLog.set(n.id, n.bad ? "〔読めない名前〕" : n.name); if (u.settled && !namesSet) namesSet = u.names; if (process.env.TRACE) { const now_ = nm(u.found).join("、"); if (now_ !== trace_) { trace_ = now_; console.log("   ［" + (u.ms / 1000).toFixed(2) + " " + u.phase + " 読んだ行 " + u.read + "］" + (now_ || "（なし）")); } } for (const h of [...u.found.sure, ...u.found.maybe]) shown.set(h.i, h.name); log.push({ ms: u.ms, phase: u.phase, key: key(u.found, want) }); if (u.phase === "settled") atSettled = u.found; });
    if (process.env.CACHE) { fs.mkdirSync(path.join(__dirname, "cache", process.env.CACHE), { recursive: true }); fs.writeFileSync(path.join(__dirname, "cache", process.env.CACHE, t.file + ".json"), JSON.stringify({ file: t.file, names: r.names, w: img.width, h: img.height, skew: r.skew, extra: r.extra, sure: r.found.sure.map((h) => h.name), maybe: r.found.maybe.map((h) => h.name), lines: r.lines.map((l) => ({ t: l.text, c: l.cut ? 1 : 0, s: +l.score.toFixed(3), cx: +l.box.cx.toFixed(1), cy: +l.box.cy.toFixed(1), w: +l.box.w.toFixed(1), h: +l.box.h.toFixed(1), a: +l.box.angle.toFixed(4) })) })); }
    const fin = new Set([...r.found.sure, ...r.found.maybe].map((h) => h.i)), gone = [...shown].filter(([i]) => !fin.has(i)).map(([, n]) => n); S.gone += gone.length;
    const finalKey = key(r.found, want); let allAt = r.ms;
    for (let i = log.length - 1; i >= 0 && log[i].key === finalKey; i--) allAt = log[i].ms;
    const fs_ = atSettled || r.found;
    let sh = 0, mh = 0, shS = 0, mhS = 0; const missed = [];
    for (const e of t.expect) {
      if (!e.idx.length) continue; S.N++;
      if (r.found.sure.some((h) => e.idx.includes(h.i))) sh++; else if (r.found.maybe.some((h) => e.idx.includes(h.i))) { mh++; missed.push("?" + e.name.split(" ")[0]); } else missed.push("×" + e.name.split(" ")[0]);
      if (fs_.sure.some((h) => e.idx.includes(h.i))) shS++; else if (fs_.maybe.some((h) => e.idx.includes(h.i))) mhS++;
    }
    const fpS = r.found.sure.filter((h) => !want.has(h.i)).map((h) => h.name), fpM = r.found.maybe.filter((h) => !want.has(h.i)).map((h) => h.name);
    S.k++; S.det += r.msDet; S.tot += r.ms; S.sure += sh; S.maybe += mh; S.sureSet += shS; S.maybeSet += mhS; S.fpS += fpS.length; S.fpM += fpM.length;
    const nFinal = finalKey ? finalKey.split(",").length : 0, setMs = r.msSettled === null ? r.ms : r.msSettled;
    if (nFinal) { S.nDrug++; S.first += r.msFirst; S.all += allAt; S.set += setMs; S.mAll = Math.max(S.mAll, allAt); S.mSet = Math.max(S.mSet, setMs); if (sh + mh > shS + mhS) S.late++; } else { S.nNone++; S.none += r.ms; S.noneV = (S.noneV || 0) + setMs; if (r.msSettled !== null) S.nNoneSet = (S.nNoneSet || 0) + 1; }
    const s = (x) => (x / 1000).toFixed(2);
    const NL = String.fromCharCode(10);
    const after = () => {
      if (process.env.NAMES) {
        const show = (a) => a.map((n) => (n.bad ? "〔読めない名前〕" : n.name || "（名前なし）") + (n.hits.length ? "→" + n.hits.map((i) => D.DRUGS[i].name).join("・") : n.prep.length ? "→準備中" : "")).join("｜") || "（なし）", ids = new Set(r.names.map((n) => n.id)), lost = [...nameLog].filter(([id]) => !ids.has(id)).map(([, n]) => n);
        console.log("   名前 " + r.names.length + "つ: " + show(r.names) + (namesSet && show(namesSet) !== show(r.names) ? NL + "     読み終わりのとき " + namesSet.length + "つ: " + show(namesSet) : "") + (lost.length ? NL + "     いちど出て消えた: " + lost.join("｜") : ""));
      }
      if (process.env.LINES) console.log("   読めた行: " + r.lines.map((l) => l.text).join(" ｜ ") + (r.extra.length ? NL + "   読み直し: " + r.extra.join(" ｜ ") : "") + NL + "   見つかった: " + r.found.sure.map((h) => h.name + (h.viaGeneric ? "(一般名)" : "")).join("、") + " ／ もしかして: " + r.found.maybe.map((h) => h.name + "←" + h.key).join("、") + " ／ 準備中: " + r.found.preparing.join("、")); };
    setTimeout(after, 0);
    console.log(`${t.file.padEnd(22)} さがす ${s(r.msDet)} 最初 ${r.msFirst === null ? " -- " : s(r.msFirst)} 全部の薬 ${nFinal ? s(allAt) : " -- "} 読み終わり ${r.msSettled === null ? " -- " : s(setMs)} 残りまで ${s(r.ms)}（読む ${s(r.msRec)}、${r.calls}回、目印 ${r.cues || 0}）  ${r.vertical ? "［横向き］" : ""}${r.turned ? "［逆さま］" : ""} 当たり ${sh}+${mh}/${t.expect.filter((e) => e.idx.length).length}（読み終わりで ${shS}+${mhS}） ${missed.join(" ")}${fpS.length ? "  まちがい: " + fpS.join(",") : ""}${fpM.length ? "  もしかして(ちがう): " + fpM.join(",") : ""}${gone.length ? "  いちど出て消えた: " + gone.join(",") : ""}`);
  }
  const a = (x, n) => +(x / Math.max(1, n) / 1000).toFixed(2);
  const sum = { set: setName, cfg, memo: memo || "", n: S.k, det: a(S.det, S.k), first: a(S.first, S.nDrug), allFound: a(S.all, S.nDrug), allFoundMax: +(S.mAll / 1000).toFixed(2), settled: a(S.set, S.nDrug), settledMax: +(S.mSet / 1000).toFixed(2), noDrug: a(S.none, S.nNone), noDrugVerdict: a(S.noneV || 0, S.nNone), noDrugSettled: (S.nNoneSet || 0) + "/" + S.nNone, total: a(S.tot, S.k), sure: +(S.sure / S.N).toFixed(3), sureOrMaybe: +((S.sure + S.maybe) / S.N).toFixed(3), atSettledSure: +(S.sureSet / S.N).toFixed(3), atSettledSureOrMaybe: +((S.sureSet + S.maybeSet) / S.N).toFixed(3), lateImages: S.late, fpSure: S.fpS, fpMaybe: S.fpM, gone: S.gone, lanes: LANES, scan: process.env.SCAN || "" };
  console.log("まとめ " + JSON.stringify(sum));
  fs.appendFileSync(path.join(__dirname, "results_scan.jsonl"), JSON.stringify({ at: new Date().toISOString(), ...sum }) + "\n");
  if (process.env.CALLS) fs.appendFileSync(path.join(__dirname, "calls.jsonl"), calls.map((c) => JSON.stringify(c)).join("\n") + "\n");
})().catch((e) => { console.error(e); process.exit(1); });
