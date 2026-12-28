// 写真の中の文字を読む係の、まとめ役（見本。2026-12-24〜25）。画面を止めないように、画面とは別の所（Web Worker）で動かす。
// まとめ役は、モデルを動かす係（engine.js）をいくつか起こして、同時に動かす（さがす絵を分けてさがす、いくつかの行を同時に読む）。
// 写真も、読んだ文字も、この端末の中だけで使う。どこにも送らず、残さない。
// 使う道具: onnxruntime-web（MIT）と、PP-OCR のモデル（PaddlePaddle、Apache-2.0）。どちらも、このサイトと同じ場所に置いたものを読む。
"use strict";
importScripts("../data.js", "../ocr_match.js", "ppocr_core.js", "yakka_names.js", "ocr_names.js", "ocr_scan.js");

const BASE = new URL(".", self.location.href).href, Q = new URL(self.location.href).searchParams;
const match = createOcrMatch({ DRUGS, PREPARING });
// 文字の場所をさがすときの設定（PP-OCRv6 tiny det の決まりの値）
const DET = { limit: 960, thresh: 0.2, boxThresh: 0.4, unclip: 1.4 };
// 同時に動かす係の数。スマホは 2、計算する所の多いパソコンは 3、メモリの少ない端末は 1。?lanes=数字 で変えて試せる
const HC = navigator.hardwareConcurrency || 2, MEM = navigator.deviceMemory || 4;
// ?gpu=1 は試し: 計算を、絵を描く部品（WebGPU）に任せる。係は1つ。使えなければ、ふつうの形にもどる
const GPU = Q.get("gpu") === "1";
const WANT = Math.max(1, Math.min(4, Number(Q.get("lanes")) || (GPU ? 1 : MEM <= 2 ? 1 : HC >= 12 ? 3 : HC >= 2 ? 2 : 1)));
let scanner = null, lanesList = [], current = 0, queue = Promise.resolve(), local = false, dead = false;

// モデルを動かす係を、別の Worker として起こす。init: モデルなどの中身
// limit: この時間（ミリ秒）で用意が終わらなければ、あきらめる（止まったままにしない。あきらめたら、別の形でやり直す）
function startEngine(init, query, limit) {
  return new Promise((resolve, reject) => {
    let w, seq = 0, up = false;
    try { w = new Worker(BASE + "engine.js" + (query || "")); } catch (e) { reject(e); return; }
    const waits = new Map();
    const call = (msg, transfer) => new Promise((res, rej) => { const id = ++seq; waits.set(id, { res, rej }); w.postMessage(Object.assign({ id }, msg), transfer || []); });
    w.onmessage = (ev) => { const m = ev.data, x = waits.get(m.id); if (!x) return; waits.delete(m.id); if (m.error) x.rej(new Error(m.error)); else x.res(m); };
    w.onerror = (e) => {
      if (e && e.preventDefault) e.preventDefault(); // 係の中のエラーを、画面まで上げない（ここで受けて、別の形でやり直す）
      const err = new Error("engine: " + ((e && e.message) || "error") + (e && e.filename ? "（" + String(e.filename).split("/").pop().split("?")[0] + ":" + (e.lineno || 0) + "）" : ""));
      for (const x of waits.values()) x.rej(err);
      waits.clear();
      if (up) { dead = true; postMessage({ type: "fail", message: err.message }); } // 動いている途中でこわれた → 画面に知らせて、作り直してもらう
      else reject(err);
    };
    const timer = limit ? setTimeout(() => { try { w.terminate(); } catch (x) { /* もう止まっている */ } reject(new Error("用意が終わりませんでした")); }, limit) : 0;
    call(Object.assign({ type: "init" }, init)).then((r0) => {
      clearTimeout(timer);
      up = true;
      resolve({
        tm: r0.tm || null,
        bench: () => call({ type: "bench" }).then((m) => ({ rec: m.rec, det: m.det })),
        det: (t, tw, th) => call({ type: "det", t, w: tw, h: th }, [t.buffer]).then((m) => m.prob),
        rec: (buf, n, tw) => call({ type: "rec", buf, n, w: tw }, [buf.buffer]).then((m) => m.lines),
      });
    }, (e) => { clearTimeout(timer); try { w.terminate(); } catch (x) { /* もう止まっている */ } reject(e); });
  });
}

// ページを開いたら、すぐに用意を始める（写真を選んでからの待ち時間をへらす）
const ready = (async () => {
  const t0 = performance.now();
  const get = async (path) => { const r = await fetch(BASE + path); if (!r.ok) throw new Error(path + " " + r.status); return r; };
  const loadWasm = (name) => get("ort/" + name).then((r) => r.arrayBuffer());
  // 計算の道具（wasm）は、受け取りながら組み立てる。1回だけ組み立てて、係どうしで分け合う
  const loadModule = async () => {
    try { if (WebAssembly.compileStreaming) return await WebAssembly.compileStreaming(get("ort/ort-wasm-simd-threaded.wasm")); } catch (e) { /* ファイルの種類の知らせがちがう、など → 下のやり方で */ }
    return WebAssembly.compile(await loadWasm("ort-wasm-simd-threaded.wasm"));
  };
  const [det, rec, dictText, wasm0] = await Promise.all([
    get("models/PP-OCRv6_tiny_det_fp16.onnx").then((r) => r.arrayBuffer()),
    get("models/PP-OCRv6_small_rec_fp16.onnx").then((r) => r.arrayBuffer()),
    get("models/ppocrv6_dict.txt").then((r) => r.text()),
    GPU ? loadWasm("ort-wasm-simd-threaded.asyncify.wasm").catch(() => null) : loadModule(), // WebGPU の試し用のファイルは、置いていないことがある（ocr/README.md）
  ]);
  const t1 = performance.now();
  const dl = dictText.split(/\r?\n/);
  if (dl[dl.length - 1] === "") dl.pop();
  const init = Object.assign({ det, rec, dict: ["", ...dl, " "] }, GPU ? { wasm: wasm0 } : { module: wasm0 });
  let gpu = false, gpuError = null, laneError = null;
  let engines = [];
  if (GPU && typeof Worker !== "undefined") {
    const got = await Promise.all(Array.from({ length: WANT }, () => startEngine(init, "?gpu=1", 45000).catch((e) => { gpuError = String((e && e.message) || e); return null; })));
    engines = got.filter(Boolean);
    gpu = engines.length > 0;
  }
  if (!engines.length && !init.module) { delete init.wasm; init.module = await loadModule(); } // WebGPU が使えなかった → ふつうの形でやり直す
  // 係を起こす。1つも起こせないとき（Worker の中から Worker を作れないブラウザなど）は、ここで1つだけ動かす
  if (!engines.length && typeof Worker !== "undefined" && Q.get("lanes") !== "0") {
    const n = gpuError ? Math.max(1, Math.min(4, Number(Q.get("lanes")) || (MEM <= 2 ? 1 : HC >= 12 ? 3 : HC >= 2 ? 2 : 1))) : WANT;
    const got = await Promise.all(Array.from({ length: n }, () => startEngine(init, "", 60000).catch((e) => { laneError = String((e && e.message) || e); console.warn(laneError); return null; })));
    engines = got.filter(Boolean);
  }
  if (!engines.length) {
    importScripts("ort/ort.wasm.min.js");
    ort.env.wasm.wasmPaths = BASE + "ort/"; ort.env.wasm.numThreads = 1; ort.env.logLevel = "error";
    createPPOCR.useModule(ort, init.module);
    const so = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
    const eng = createPPOCR.engine({ ort, det: await ort.InferenceSession.create(det, so), rec: await ort.InferenceSession.create(rec, so), dict: init.dict });
    engines = [eng]; local = true;
  }
  scanner = createScanner({ ocr: createPPOCR({ engines }), match, speller: ocrNames.createSpeller(YAKKA_NAMES, match.key), now: () => performance.now() });
  lanesList = engines;
  // 確かめ用: 大きなファイルごとの、受け取るのにかかった時間と、通ってきた大きさ（KB）、もとの大きさ（KB）
  const net = (performance.getEntriesByType ? performance.getEntriesByType("resource") : []).filter((r) => r.decodedBodySize > 5e5).map((r) => ({ f: r.name.split("/").pop().split("?")[0].slice(-12), ms: Math.round(r.duration), kb: Math.round(r.encodedBodySize / 1000), full: Math.round(r.decodedBodySize / 1000), sent: Math.round((r.transferSize || 0) / 1000) }));
  return { load: Math.round(t1 - t0), setup: Math.round(performance.now() - t1), lanes: engines.length, local, cores: HC, gpu, gpuError, laneError, eng: engines.map((e) => e.tm || null), webgpu: !!(self.navigator && self.navigator.gpu), coi: !!self.crossOriginIsolated, net };
})();
ready.then((t) => postMessage(Object.assign({ type: "ready" }, t)), (e) => postMessage({ type: "fail", message: String((e && e.message) || e) }));

// ひと息つく（「やめて」の知らせを受け取れるように）。係が別の Worker のときは、返事を待つ間に受け取れるので、要らない
const ch = new MessageChannel();
let wake = null;
ch.port1.onmessage = () => { const f = wake; wake = null; if (f) f(); };
const breathe = () => new Promise((res) => { wake = res; ch.port2.postMessage(0); });

async function run(m) {
  const id = m.id;
  try {
    await ready;
    if (current !== id) return;
    if (dead) throw new Error("engine stopped");
    const img = { data: new Uint8ClampedArray(m.buffer), width: m.width, height: m.height };
    if (m.warm) {
      // あたため: 画面が作った、作りものの絵を、薬の名前の行まで読んでおく（最初の写真だけ遅くなるのを防ぐ）。写真が来たら、次の1行でやめる
      const a = performance.now();
      const w = await scanner.scan(img, { det: DET, tail: false }, async () => { if (local) await breathe(); return current !== id; });
      const stopped = current !== id;
      let bench = null; // 確かめ用: あたためが終わったら、端末の速さを測っておく（写真が来ていたら、しない）
      if (!stopped && lanesList[0] && lanesList[0].bench) { try { bench = await lanesList[0].bench(); } catch (e) { bench = null; } }
      postMessage({ type: "warmed", ms: Math.round(performance.now() - a), found: w.found.sure.length, stopped, det: Math.round(w.msDet), rec: Math.round(w.msRec), calls: w.calls, bench });
      return;
    }
    const r = await scanner.scan(img, Object.assign({ det: Object.assign({}, DET, m.det) }, m.opt), async (u) => {
      postMessage({ type: "progress", id, phase: u.phase, found: u.found, names: u.names, read: u.read, total: u.total, ms: Math.round(u.ms), cues: u.cues });
      if (local) await breathe();
      return current !== id; // 「やめて」と言われていたら、ここでやめる
    });
    if (current !== id) return;
    postMessage({ type: "done", id, found: r.found, names: r.names, lines: r.lines.map((l) => l.text), t: { det: Math.round(r.msDet), first: r.msFirst === null ? null : Math.round(r.msFirst), settled: r.msSettled === null ? null : Math.round(r.msSettled), total: Math.round(r.ms), rec: Math.round(r.msRec), calls: r.calls, cues: r.cues, boxes: r.boxes.length, lanes: r.lanes, detMs: r.detMs, turned: r.turned, vertical: r.vertical, w: m.width, h: m.height } });
  } catch (e) {
    if (!m.warm) postMessage({ type: "error", id, message: String((e && e.message) || e) });
  }
}

self.onmessage = (ev) => {
  const m = ev.data;
  if (m.type === "cancel") { current = 0; return; }
  if (m.type !== "scan") return;
  current = m.id; // 前の写真を読んでいる途中なら、それは次の1行でやめる
  queue = queue.then(() => run(m));
};
