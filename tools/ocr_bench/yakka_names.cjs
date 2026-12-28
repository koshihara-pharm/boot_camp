// 国の薬のリスト（薬価基準収載品目リスト。内用薬）から、名前だけを取り出して ocr/yakka_names.js を作る。写真から読み取った名前の、つづりを直すために使う（ocr/ocr_names.js の createSpeller）。
//   node tools/ocr_bench/yakka_names.cjs <行の JSON>
// 行の JSON: 厚生労働省のページの Excel（内用薬）を、行の配列にしたもの（1行目は見出し、8番目が品名）
//   https://www.mhlw.go.jp/topics/2026/04/tp20260401-01.html
"use strict";
const fs = require("fs"), path = require("path"), ROOT = path.join(__dirname, "..", "..");
const { nameIn } = require(path.join(ROOT, "ocr", "ocr_names.js"));
const rows = JSON.parse(fs.readFileSync(path.resolve(process.argv[2]), "utf8")).slice(1), heads = new Set();
for (const r of rows) {
  const n = nameIn(String(r[7] || ""));
  // n.broken: 本物の名前なのに、読みまちがい（くずれた名前）に見えるもの（「チノカプセル」「ツムラ茵ちん蒿湯エキス顆粒」など）。リストに入れておくと、読みまちがいと見なくなる
  if (n && (n.head.length >= 3 || n.broken)) heads.add(n.head.replace(/・$/, ""));
}
const list = [...heads].sort();
fs.writeFileSync(path.join(ROOT, "ocr", "yakka_names.js"), `// 薬の名前のリスト（${list.length}個）。写真から読み取った名前の、つづりを直すために使う（「タケブロン」→「タケプロン」）。名前だけで、値段や説明は入れていない
// 出どころ: 厚生労働省「薬価基準収載品目リスト（内用薬）」（令和8年12月15日適用）を加工して作成 https://www.mhlw.go.jp/topics/2026/04/tp20260401-01.html
// 作り直すとき: node tools/ocr_bench/yakka_names.cjs <行の JSON>
(typeof self !== "undefined" ? self : globalThis).YAKKA_NAMES = "${list.join("|")}".split("|");
if (typeof module !== "undefined") module.exports = globalThis.YAKKA_NAMES;
`);
console.log(`${rows.length}行から、${list.length}個の名前`);
