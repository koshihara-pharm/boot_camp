// モデル（onnx）の中の重みを、32ビットの小数から 16ビットの小数に書きかえて、ファイルを約半分にする。
//   node tools/ocr_bench/fp16.cjs <もとの .onnx> <書き出す .onnx>
// 計算のやり方は変えない: 重みのすぐ後ろに「32ビットにもどす」（Cast）を1つ足すだけ。onnxruntime が、用意のときに1回だけもどして、あとは今までどおり 32ビットで計算する。
// 入れるもの（パッケージ）は要らない。onnx は protobuf の形なので、要る所だけを自分で読み書きする
"use strict";
const fs = require("fs");

// ---- protobuf の読み書き（要る分だけ） ----
function fields(buf) {
  const out = []; let p = 0;
  const leb = () => { let r = 0n, s = 0n, b; do { b = buf[p++]; r |= BigInt(b & 0x7f) << s; s += 7n; } while (b & 0x80); return r; };
  while (p < buf.length) {
    const at = p, key = Number(leb()), no = key >> 3, wt = key & 7;
    if (wt === 0) { const v = leb(); out.push({ no, wt, v, raw: buf.subarray(at, p) }); }
    else if (wt === 1) { p += 8; out.push({ no, wt, raw: buf.subarray(at, p) }); }
    else if (wt === 5) { p += 4; out.push({ no, wt, raw: buf.subarray(at, p) }); }
    else if (wt === 2) { const n = Number(leb()), v = buf.subarray(p, p + n); p += n; out.push({ no, wt, v, raw: buf.subarray(at, p) }); }
    else throw new Error("知らない形: " + wt);
  }
  return out;
}
const varint = (n) => { let v = BigInt(n); const b = []; do { let x = Number(v & 0x7fn); v >>= 7n; if (v) x |= 0x80; b.push(x); } while (v); return Buffer.from(b); };
const fVar = (no, n) => Buffer.concat([varint(no << 3), varint(n)]);
const fBytes = (no, b) => Buffer.concat([varint((no << 3) | 2), varint(b.length), b]);
const fStr = (no, s) => fBytes(no, Buffer.from(s, "utf8"));

// ---- 32ビットの小数 → 16ビットの小数（いちばん近い値。まん中のときは偶数） ----
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function half(v) {
  f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, e = (x >>> 23) & 0xff, m = x & 0x7fffff;
  if (e === 255) return s | 0x7c00 | (m ? 0x200 : 0);
  const ne = e - 112;
  if (ne >= 31) return s | 0x7c00;
  if (ne <= 0) { if (ne < -10) return s; const mm = m | 0x800000, sh = 14 - ne; let r = mm >>> sh; const rem = mm & ((1 << sh) - 1), hf = 1 << (sh - 1); if (rem > hf || (rem === hf && (r & 1))) r++; return s | r; }
  let r = (ne << 10) | (m >>> 13); const rem = m & 0x1fff; if (rem > 0x1000 || (rem === 0x1000 && (r & 1))) r++;
  return s | r;
}

const FLOAT = 1, FLOAT16 = 10, MIN = 256; // 256個より少ない重みは、小さいのでそのまま
let nConv = 0, nKeep = 0, over = 0, worst = 0;
// TensorProto → { 名前, 書きかえた TensorProto }。書きかえないものは null
function shrink(t, name) {
  const fs_ = fields(t), type = Number((fs_.find((f) => f.no === 2) || { v: 0n }).v);
  if (type !== FLOAT) return null;
  const raw = fs_.find((f) => f.no === 9), fl = fs_.filter((f) => f.no === 4);
  let data;
  if (raw) { const b = Buffer.from(raw.v); data = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
  else if (fl.length === 1 && fl[0].wt === 2) { const b = Buffer.from(fl[0].v); data = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
  else return null;
  if (data.length < MIN) { nKeep++; return null; }
  const out = Buffer.alloc(data.length * 2);
  for (let i = 0; i < data.length; i++) { const h = half(data[i]); if ((h & 0x7c00) === 0x7c00) over++; out.writeUInt16LE(h, i * 2); worst = Math.max(worst, Math.abs(data[i])); }
  if (over) throw new Error("16ビットに入らない大きな数があります");
  nConv++;
  const dims = fs_.filter((f) => f.no === 1).map((f) => f.raw);
  return Buffer.concat([...dims, fVar(2, FLOAT16), fStr(8, name), fBytes(9, out)]);
}
const cast = (from, to) => Buffer.concat([fStr(1, from), fStr(2, to), fStr(3, "Cast_" + from), fStr(4, "Cast"), fBytes(5, Buffer.concat([fStr(1, "to"), fVar(3, FLOAT), fVar(20, 2)]))]);

function convert(model) {
  return Buffer.concat(fields(model).map((f) => {
    if (f.no !== 7) return f.raw; // 7: graph
    const casts = [], inits = [], rest = [];
    for (const g of fields(f.v)) {
      if (g.no === 5) { // initializer
        const name = fields(g.v).find((x) => x.no === 8).v.toString("utf8"), t = shrink(g.v, name + "__f16");
        if (t) { inits.push(fBytes(5, t)); casts.push(fBytes(1, cast(name + "__f16", name))); } else inits.push(g.raw);
      } else if (g.no === 1) { // node。重みが Constant として入っているときは、initializer に移す
        const nf = fields(g.v), op = (nf.find((x) => x.no === 4) || { v: Buffer.alloc(0) }).v.toString("utf8");
        const at = op === "Constant" ? nf.filter((x) => x.no === 5).map((x) => fields(x.v)).find((a) => a.some((x) => x.no === 5)) : null;
        const outName = op === "Constant" ? nf.find((x) => x.no === 2).v.toString("utf8") : "";
        const t = at ? shrink(at.find((x) => x.no === 5).v, outName + "__f16") : null;
        if (t) { inits.push(fBytes(5, t)); casts.push(fBytes(1, cast(outName + "__f16", outName))); } else rest.push(g.raw);
      } else rest.push(g.raw);
    }
    // 順番: 32ビットにもどす Cast を、いちばん前に置く（使う所より先にないといけない）
    return fBytes(7, Buffer.concat([...casts, ...rest, ...inits]));
  }));
}

if (require.main === module) {
  const [src, dst] = process.argv.slice(2);
  const a = fs.readFileSync(src), b = convert(a);
  fs.writeFileSync(dst, b);
  console.log(`${src} ${(a.length / 1e6).toFixed(2)}MB → ${dst} ${(b.length / 1e6).toFixed(2)}MB（書きかえた重み ${nConv}、そのまま ${nKeep}、いちばん大きい数 ${worst.toFixed(1)}）`);
}
module.exports = { convert, half };
