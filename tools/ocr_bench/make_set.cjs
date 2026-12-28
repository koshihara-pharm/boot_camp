// 作りものの薬情の画像を、画面なしの Chrome で1枚ずつ作る。使い方: node make_set.cjs [quick|full|yakutai]（yakutai は薬袋。gen_fukuro.html）
const { execFileSync } = require("child_process");
const fs = require("fs"), path = require("path");
const sharp = require("sharp");
const { SETS } = require("./sets.js");
const CHROME = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"].find(fs.existsSync);
const OUT = path.join(__dirname, "set"); fs.mkdirSync(OUT, { recursive: true });
const quick = [[1, 0, 0, 2, 1], [2, 1, 2, 0, 2], [3, 2, 0, 1, 1], [4, 3, 1, 0, 2], [1, 4, 4, 1, 3], [2, 5, 3, 0, 1], [3, 6, 0, 1, 1], [1, 3, 5, 2, 0]];
const full = [];
for (let s = 0; s < SETS.length; s++) for (let l = 1; l <= 4; l++) full.push([l, s, (s + l) % 6, (s + l) % 3, (s * 3 + l) % 4]);
const which = process.argv[2] || "quick";
// 薬袋: [袋の形, 薬の組, 字, 半角カナ, 写真らしさ, 入れる薬]
const yakutai = [];
for (let s = 0; s < SETS.length; s++) {
  yakutai.push([1, s, s % 6, s % 3, s % 4], [4, s, (s + 3) % 6, (s + 1) % 3, (s + 2) % 4]);
  yakutai.push([2, s, (s + 1) % 6, (s + 2) % 3, (s + 1) % 4, [s % 5]], [2, s, (s + 4) % 6, 0, (s + 3) % 4, [(s + 2) % 5]], [3, s, (s + 2) % 6, s % 2, (s + 3) % 4, [3, 4]]);
}
for (let p = 0; p < 4; p++) yakutai.push([5, p, p, 0, p, []]);
const list = { full, yakutai }[which] || quick;
// 下の白い余白を切る（写真は、紙がわくいっぱいに写るので）
async function cropBottom(png, p) {
  const meta = await sharp(png).metadata();
  const { data, info } = await sharp(png).resize({ width: 140 }).greyscale().raw().toBuffer({ resolveWithObject: true });
  let last = 0;
  for (let y = 0; y < info.height; y++) { let min = 255; for (let x = 0; x < info.width; x++) min = Math.min(min, data[y * info.width + x]); if (min < 245) last = y; }
  const h = Math.min(meta.height, Math.round((last + 1) * meta.width / 140) + (p ? 0 : 80));
  if (h < meta.height - 40) { const buf = await sharp(png).extract({ left: 0, top: 0, width: meta.width, height: h }).png().toBuffer(); fs.writeFileSync(png, buf); }
}
(async () => {
  const truth = [];
  for (const [l, s, f, hk, p, n] of list) {
    const id = `${which[0]}_l${l}s${s}f${f}h${hk}p${p}` + (n && n.length ? "n" + n.join("") : "");
    const png = path.join(OUT, id + ".png");
    const url = "file:///" + path.join(__dirname, which === "yakutai" ? "gen_fukuro.html" : "gen.html").replace(/\\/g, "/") + `?l=${l}&s=${s}&f=${f}&hk=${hk}&p=${p}` + (n && n.length ? "&n=" + n.join(",") : "");
    if (process.argv[3] === "force" || (!fs.existsSync(png) && !fs.existsSync(path.join(OUT, id + ".jpg")))) {
      execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2", "--window-size=1400,1750", `--screenshot=${png}`, url], { stdio: "ignore", timeout: 60000 });
    }
    if (fs.existsSync(png)) await cropBottom(png, p);
    let file = id + ".png";
    if (p >= 1 && fs.existsSync(png)) {
      // 写真らしく: JPEG にする。p=3 は、ざらつき（ノイズ）も足す
      let img = sharp(png);
      if (p === 3) {
        const meta = await img.metadata();
        const noise = await sharp({ create: { width: meta.width, height: meta.height, channels: 3, background: { r: 128, g: 128, b: 128 }, noise: { type: "gaussian", mean: 128, sigma: 22 } } }).png().toBuffer();
        img = sharp(await img.composite([{ input: noise, blend: "soft-light" }]).toBuffer());
      }
      await img.jpeg({ quality: p === 3 ? 55 : 82 }).toFile(path.join(OUT, id + ".jpg"));
      fs.unlinkSync(png);
    }
    if (p >= 1) file = id + ".jpg";
    truth.push({ file, l, s, f, hk, p, expect: (n ? n.map((i) => SETS[s][i]) : SETS[s]).map((d) => ({ name: d.name, idx: d.idx })) });
    console.log("ok", file);
  }
  fs.writeFileSync(path.join(OUT, `truth_${which}.json`), JSON.stringify(truth, null, 1));
})();
