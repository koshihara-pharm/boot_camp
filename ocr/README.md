# ocr/ — 写真の文字を読む道具（見本 try_ocr.html が使う）

写真も、読んだ文字も、端末の中だけで使う。どこにも送らず、残さない。

## 自分で書いたもの

- worker.js — まとめ役（画面とは別の所で動く）
- engine.js — モデルを動かす係（まとめ役が、いくつか起こして同時に動かす）
- ocr_scan.js — 読む順番（薬の名前の行から先に読み、読めた薬からすぐ知らせる）
- ocr_names.js — 読めた行から、薬の名前だけを取り出して、画面に出す一覧にする（サイトにない薬も出す。濃さ・量の数字は出さない）
- ppocr_core.js — 絵を数字にする、文字の場所を四角にする、行を切り出す
- mihon.jpg — 「見本の写真でためす」で読む、作りものの説明書（名前も薬局も架空。tools/ocr_bench の make_set.cjs で作った）

薬の名前に当てはめる所は、1つ上のフォルダの ocr_match.js。言葉だけの試しは `node tools/ocr_test.cjs`。

## よそから持ってきたもの

| ファイル | 出どころ | 使ってよい決まり |
|---|---|---|
| models/PP-OCRv6_tiny_det_fp16.onnx（文字の場所をさがす） | https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_det_onnx の inference.onnx を、軽くしたもの | Apache-2.0 |
| models/PP-OCRv6_small_rec_fp16.onnx（文字を読む） | https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx の inference.onnx を、軽くしたもの | Apache-2.0 |
| models/ppocrv6_dict.txt（読むモデルの文字の表） | PaddlePaddle（PP-OCRv6） | Apache-2.0 |
| ort/ の3つ（onnxruntime-web 1.31.1 の dist から） | npm の onnxruntime-web | MIT |
| yakka_names.js（薬の名前のリスト。つづりの読みまちがいを直すのに使う） | 「薬価基準収載品目リスト（内用薬）」（厚生労働省。令和8年12月15日適用）（https://www.mhlw.go.jp/topics/2026/04/tp20260401-01.html ）を加工して作成 | 公共データ利用規約（第1.0版）。出どころと、加工したことを書く（2026-12-28 に、厚生労働省の利用規約のページで確かめた） |

- モデル2つは、2026-12-28 に中身を変えた: 重み（数字の表）を 32ビットから 16ビットの小数にして、大きさを半分にした（21.2MB → 10.6MB、1.8MB → 0.9MB）。計算のやり方は同じ。
  作り方: `node tools/ocr_bench/fp16.cjs <もとの inference.onnx> <書き出すファイル>`。もとの2つは、2026-12-26 に中身（sha256）が上の場所のファイルと同じことを確かめてある
- 見本 75枚（作りもの 36、世の中 39）で、もとのモデルとくらべた: 74枚は、当たりの数が同じ。1枚は、薬の1つが「見つかった」から「もしかして」に変わった
- ほかのファイル（文字の表、ort/）は、中身を変えていない
- yakka_names.js は、名前だけを取り出したもの（会社の名前、濃さ、値段は入れていない）。塗り薬・貼り薬・目薬は、入っていない（内用薬のリストのため）。このリストにある名前は、短くても（「チノカプセル」「KM散」）、ひらがながまざっていても（「茵ちん蒿湯」）、「うまく読めない名前」にはしない。作り方: `node tools/ocr_bench/yakka_names.cjs <行の JSON>`

## 入れていないもの

- `?gpu=1`（WebGPU の試し）に要る3つのファイル（ort.webgpu.min.js、ort-wasm-simd-threaded.asyncify.mjs、ort-wasm-simd-threaded.asyncify.wasm。あわせて約 29MB）。試すときは、npm の onnxruntime-web 1.31.1 の dist から ort/ に置く。置いていないときに ?gpu=1 で開いても、ふつうの形で動く（2026-12-26 に確かめた）
