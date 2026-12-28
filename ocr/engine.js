// モデルを動かす係（見本。2026-12-25）。まとめ役（worker.js）が、この係をいくつか起こして、同時に動かす。
// ここに来るのは、絵から作った数字だけ。出すのは、文字の場所の地図と、読めた文字だけ。どこにも送らず、残さない。
// 使う道具: onnxruntime-web（MIT）と、PP-OCR のモデル（PaddlePaddle、Apache-2.0）。どちらも、このサイトと同じ場所に置いたものを使う。
"use strict";
// ?gpu=1 のとき（試し）: 計算を、絵を描く部品（WebGPU）に任せる。使えなければ、まとめ役が、ふつうの形（WASM）でやり直す
const GPU = /[?&]gpu=1/.test(self.location.search);
importScripts(GPU ? "ort/ort.webgpu.min.js" : "ort/ort.wasm.min.js", "ppocr_core.js");

const BASE = new URL(".", self.location.href).href;
ort.env.wasm.wasmPaths = BASE + "ort/";
ort.env.wasm.numThreads = 1; // 係を分けて同時に動かすので、係の中では1つずつ計算する
ort.env.logLevel = "error";
let eng = null;

self.onmessage = async (ev) => {
  const m = ev.data;
  try {
    if (m.type === "init") {
      if (m.module) createPPOCR.useModule(ort, m.module); // まとめ役が1回だけ組み立てたものを使う（係ごとに、読みこみも組み立てもしない）
      else if (m.wasm) ort.env.wasm.wasmBinary = m.wasm;
      if (GPU && !(self.navigator && self.navigator.gpu)) throw new Error("WebGPU が使えません");
      const so = { executionProviders: [GPU ? "webgpu" : "wasm"], graphOptimizationLevel: "all" };
      const tm = {}, ck = () => performance.now(); let a = ck(); // 確かめ用: 用意の、どこに時間がかかったか
      const det = await ort.InferenceSession.create(m.det, so); tm.det = Math.round(ck() - a); a = ck();
      const rec = await ort.InferenceSession.create(m.rec, so); tm.rec = Math.round(ck() - a); a = ck();
      eng = createPPOCR.engine({ ort, det, rec, dict: m.dict });
      // からの絵での試し読みは、ここではしない（2026-12-28。写真がもう選んであるときは、その分だけ早く読みはじめられる。
      // 写真がまだのときは、画面が作った絵で、あたためをする。try_ocr.html の warmUp）
      postMessage({ id: m.id, ok: true, tm });
    } else if (m.type === "bench") {
      // 確かめ用: からの絵で、同じ計算をくり返して、1回ごとの時間を測る（端末の速さを知るため）
      const ck = () => performance.now(), rec = [], det = [];
      for (let i = 0; i < 6; i++) { const a = ck(); await eng.rec(new Float32Array(3 * 48 * 320), 1, 320); rec.push(Math.round(ck() - a)); }
      for (let i = 0; i < 3; i++) { const a = ck(); await eng.det(new Float32Array(3 * 160 * 160), 160, 160); det.push(Math.round(ck() - a)); }
      postMessage({ id: m.id, rec, det });
    } else if (m.type === "det") {
      const prob = new Float32Array(await eng.det(m.t, m.w, m.h));
      postMessage({ id: m.id, prob }, [prob.buffer]);
    } else if (m.type === "rec") {
      postMessage({ id: m.id, lines: await eng.rec(m.buf, m.n, m.w) });
    }
  } catch (e) {
    postMessage({ id: m.id, error: String((e && e.message) || e) });
  }
};
