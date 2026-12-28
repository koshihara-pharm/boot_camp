// 見本のページ（try_ocr.html）を、非公開のためしのページ（claude.ai の artifact。自分だけが https で開ける）の形にして、1つのフォルダに書き出す。
//   node tools/ocr_bench/kojin_page.cjs <書き出すフォルダ> [data.js の場所（本番のものを使うとき）]
// なぜ要るか: iPhone（iOS 27）は、家の中の http://… のページでは、計算を速くするしくみを止める。スマホの速さは、https のページで見る（README.md の「スマホで速さを見るとき」）
// ここで変えるのは、次の4つだけ。読む流れは、見本のページと同じ
//   1. 薬の画面へのリンクを、公開中のサイトに向ける（このページの中には、薬の画面がないため）
//   2. ページの説明（claude:search）を足す（置き場の決まり）
//   3. かかった時間などの数字を、ページの中の記録（db の hayasa）に残す。写真、読んだ文字、薬の名前は残さない
//   4. そのことを、画面に1文で書く
"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..", "..");
const [out, dataPath] = process.argv.slice(2);
if (!out) { console.error("書き出すフォルダを書いてください"); process.exit(1); }
const SITE = "https://koshihara-pharm.github.io/boot_camp/";

let html = fs.readFileSync(path.join(ROOT, "try_ocr.html"), "utf8").replace(/\r\n/g, "\n");
const put = (a, b) => { const n = html.split(a).length - 1; if (n !== 1) throw new Error(n + " 回: " + a.slice(0, 60)); html = html.replace(a, () => b); };
put("<!doctype html>", "<!DOCTYPE html>");
put("<title>写真で探す（見本）｜子どものお薬サポート</title>\n", `<title>写真で探す（ためし）</title>
<meta name="claude:search" content="お薬の説明書の写真を撮るか選ぶと、書いてある薬の名前を読み取って一覧にし、1つずつ、公開中のサイトの薬と照合した結果（一致しました・もしかして・見つかりません）をつける、スマホ用のためしのページ。サイトにある粉薬は、押すとその薬の画面が開く。写真は、開いたスマホの中だけで読む。うすいピンクの地に、オレンジの大きなボタンが1つ。別の呼び名: OCR、文字の読み取り、薬の検索。">
<script>
  // 薬の画面へのリンクは、公開中のサイトに向ける
  window.__ocrSite = ${JSON.stringify(SITE)};
  // かかった時間などの数字を、あとで記録に残すために、ためておく（下のほうの台本が、記録に入れる）
  window.__ocrLogQ = [];
  window.__ocrLog = function (m) { if (window.__ocrLogQ.length < 300) window.__ocrLogQ.push(m); if (window.__ocrSave) window.__ocrSave(); };
</script>
`);
put(`どこにも送りません。</p>\n`, `どこにも送りません。かかった時間などの数字と、スマホの種類だけ、このページに残します。</p>\n`);
put("</body>", `<script>
// 記録: 数字と、スマホの種類だけ。写真、読んだ文字、薬の名前は入れない（入れる中身は、上の log() を呼ぶ所だけで決まる）
(async () => {
  for (let i = 0; i < 50 && !(window.claude && window.claude.use); i++) await new Promise((r) => setTimeout(r, 200));
  if (!(window.claude && window.claude.use)) return;
  const db = await window.claude.use("db").catch(() => null);
  if (!db) return;
  const at = new Date().toISOString(), id = at.replace(/[^0-9]/g, "").slice(0, 14) + "-" + Math.random().toString(36).slice(2, 6);
  let busy = false, dirty = false;
  window.__ocrSave = async () => {
    if (busy) { dirty = true; return; }
    busy = true;
    do { dirty = false; try { await db.doc("hayasa/" + id).set({ at, json: JSON.stringify(window.__ocrLogQ) }); } catch (e) { console.warn("記録に残せませんでした", e); } } while (dirty);
    busy = false;
  };
  window.__ocrSave();
})();
</script>
</body>`);

const files = [
  [dataPath ? path.resolve(dataPath) : path.join(ROOT, "data.js"), "data.js"],
  [path.join(ROOT, "ocr_match.js"), "ocr_match.js"],
  ...["worker.js", "engine.js", "ppocr_core.js", "yakka_names.js", "ocr_names.js", "ocr_scan.js", "mihon.jpg", "ort/ort.wasm.min.js", "ort/ort-wasm-simd-threaded.mjs", "ort/ort-wasm-simd-threaded.wasm", "models/ppocrv6_dict.txt"].map((f) => [path.join(ROOT, "ocr", f), "ocr/" + f]),
  // モデルの名前は、worker.js に書いてあるものを使う
  ...[...fs.readFileSync(path.join(ROOT, "ocr", "worker.js"), "utf8").matchAll(/models\/[\w.-]+\.onnx/g)].map((m) => m[0]).filter((f, i, a) => a.indexOf(f) === i).map((f) => [path.join(ROOT, "ocr", f), "ocr/" + f]),
];
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "index.html"), html);
let total = Buffer.byteLength(html);
for (const [src, as] of files) { const to = path.join(out, as); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(src, to); total += fs.statSync(to).size; }
console.log(`${files.length + 1} 個のファイル、合わせて ${(total / 1e6).toFixed(1)}MB を ${out} に書き出しました`);
