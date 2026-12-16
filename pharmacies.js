// 薬局ごとの入口（2026-12-16 ユーザーの指示「QRコード、リンクをつくり、薬局におけるように」）
// サイトは1つ。薬局ごとのリンク https://koshihara-pharm.github.io/boot_camp/?ph=ID で開くと、
// 画面の下に「（薬局の名前）のLINEで相談する」ボタンが出る。行き先はその薬局のLINE公式アカウント。
// 薬局を足すとき: 下に1行足し、python3 tools/yakkyoku_qr.py ID で QR を作る（yakkyoku/qr/ID.png）。
//   id   : リンクの ?ph= の後ろ。半角の英小文字・数字・ハイフンだけ
//   name : ボタンと掲示物に出す名前
//   line : LINE公式アカウントの友だち追加のURL（https://line.me/R/ti/p/@xxxx の形）。空なら見本として、押すと説明が出る
const PHARMACIES = {
  demo: { name: "見本薬局", line: "" },
};
