// チャットの使い方の動画（tools/douga の guide.html でできた video/chat-guide.mp4）に、うさぎ薬剤師を右上の丸い枠で重ねる。kaisetsu/make.mjs をもとにした
// 使い方（avatar-video のフォルダで）: BASE=リポジトリの場所/ node kaisetsu/make_guide.mjs chat-guide usagi-yaku
// 声は、もとの動画と同じ yomiscript の音（tools/douga/work/*.wav）。その音に合わせて口を動かす
import { avatarAspect, compileTimeline, loadAvatar, render, toWav } from "avatarscript";
import { readFileSync, existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";

const B = process.env.BASE ?? "../boot_camp/";
const name = process.argv[2] ?? "chat-guide", who = process.argv[3] ?? "usagi-yaku";
const FPS = 30, W = 720, H = 1280;
const R = 76, CX = 604, CY = 130;           // 丸い枠の半径と中心（絵と文のあいだの右がわ）。4歳からの動画で、耳が薬の袋にかからない大きさと位置
const SRC = 330, AH = 206;                    // アバターを描く高さと、動画に置くときの高さ（描いたものを縮めて置く）
const len = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());

// 1. もとの動画と同じ決まりで、声が入る時刻を出す（rec.html: 録画の始まり 0.1秒、場面の頭の間 0.4秒、声のあと 1.0秒）
const scenes = JSON.parse(readFileSync(B + `tools/douga/cfg/${name}.json`, "utf8")).scenes;
let t = 0.1, endScene = 0; const lines = [];
for (const sc of scenes) {
  if (sc.end) endScene = t;                   // 終わりの画面が始まる時刻
  if (!sc.voice) continue;
  const wav = B + "tools/douga/work/" + sc.voice, d = len(wav);
  const ys = readFileSync(B + "tools/douga/yomi/" + sc.voice.replace(".wav", ".ys"), "utf8");
  lines.push({ text: [...ys.matchAll(/<t:([^>]*)>/g)].map((m) => m[1]).join(""), audio: wav, start: t + 0.4, dur: d });
  t += d + 1.4 + (sc.pad || 0);               // guide.html の決まり（pad は、画面をゆっくり見せる場面の足し）
}
const endAt = t, total = len(B + `video/${name}.mp4`);

// 2. 表情と動き: 最初にあいさつ、途中はときどきうなずく、最後はうれしい顔で笑う
const segs = lines.map((l, i) => ({
  text: l.text, audio: l.audio, start: l.start,
  emotion: i === 0 || i === lines.length - 1 ? "happy" : "relaxed",
  motions: i === 0 ? [{ motion: "greet" }] : i === lines.length - 1 ? [{ motion: "giggle" }] : i % 2 === 0 ? [{ motion: "nod" }] : [],
}));
const avatar = await loadAvatar(`./avatar-${who}`);
const { score, audio } = await compileTimeline(segs, { lang: "ja", duration: total, view: { background: "transparent" } });
const wav = `kaisetsu/${name}-${who}.wav`, webm = `kaisetsu/${name}-${who}.webm`;
await writeFile(wav, toWav(audio));
const sw = Math.round((SRC * avatarAspect(avatar.rig)) / 2) * 2, aw = Math.round((AH * avatarAspect(avatar.rig)) / 2) * 2;
if (!(process.argv.includes("reuse") && existsSync(webm))) await render({ avatar, score, audioPath: wav, audio: false, out: webm, width: sw, height: SRC, fps: FPS });
console.log("アバターができた", aw, AH, lines.map((l) => l.start.toFixed(2)).join(" "));

// 3. 丸い枠の中にアバターを入れて、もとの動画に重ねる。枠より上（耳）は、はみ出してよい
const ax = Math.round(CX - aw / 2), ay = CY + R - AH + 6;     // アバターの下のふちを、枠の下のふちに合わせる
const cx = CX - ax, cy = CY - ay;                              // アバターの絵の中での、枠の中心
const fadeOut = ((endScene || endAt) - 0.3).toFixed(2);                     // 最後の画面（サイトの名前と URL）の前に消す
const fc =
  `color=c=black@0:s=${W}x${H}:r=${FPS},format=rgba[c];` +
  `[1:v]scale=${Math.round(720 * R / 100)}:${Math.round(1280 * R / 100)}:flags=lanczos[disc];[c][disc]overlay=${Math.round(CX - 605.5 * R / 100)}:${Math.round(CY - 914.5 * R / 100)}:format=auto[d];` +
  `[2:v]scale=${aw}:${AH}:flags=lanczos,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*if(lt(Y,${cy})+lte(hypot(X-${cx},Y-${cy}),${R - 3}),1,0)'[av];` +
  `[d][av]overlay=${ax}:${ay}:format=auto,fade=t=in:st=0.15:d=0.35:alpha=1,fade=t=out:st=${fadeOut}:d=0.3:alpha=1[layer];` +
  `[0:v]fps=${FPS}[base];[base][layer]overlay=0:0:shortest=1[vout]`;
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", B + `video/${name}.mp4`, "-loop", "1", "-framerate", String(FPS), "-i", "kaisetsu/disc.png", "-c:v", "libvpx-vp9", "-i", webm,
  "-filter_complex", fc, "-map", "[vout]", "-map", "0:a", "-t", String(total), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-c:a", "copy", "-movflags", "+faststart", `kaisetsu/${name}-${who}.mp4`], { stdio: "inherit" });
console.log("できた", `kaisetsu/${name}-${who}.mp4`, total.toFixed(1), "秒。うさぎが消える時刻", fadeOut);
