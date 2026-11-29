// 返事が英語になっていないかを、返事が終わるとき（Stop フック）に確かめる（2026-11-23 ユーザーの指示「今後、英語にならないようにフック設定して」）
// CLAUDE.md の決まり: ユーザーが読む文は、1文残らず日本語で書く。コード、コマンド、ファイルの名前、英語の原文の引用は英語のままでよい
//
// しくみ:
// - 会話の記録（transcript）から、このターンで Claude が書いた文（返事の本文と、「次の一歩」の箱の文）を集める
// - コードのかたまり、`…` の中、URL、ファイルの場所は数えない
// - 日本語の字（ひらがな・カタカナ・漢字）と、英語の字（A〜Z）を数え、英語が多ければ止めて、日本語で書き直させる
// - 書き直しのあとにもう一度止めることはしない（stop_hook_active のとき）。止まらなくなるのを防ぐため
import fs from "node:fs";

let input = "";
process.stdin.on("data", (c) => (input += c));
process.stdin.on("end", () => {
  let hook = {};
  try { hook = JSON.parse(input || "{}"); } catch { process.exit(0); }
  if (hook.stop_hook_active) process.exit(0);
  const path = hook.transcript_path;
  if (!path || !fs.existsSync(path)) process.exit(0);

  const lines = fs.readFileSync(path, "utf8").trim().split("\n");
  const texts = [];
  // 後ろからたどり、ユーザーの言葉（道具の結果ではない文）に当たったら止める
  for (let i = lines.length - 1; i >= 0; i--) {
    let j; try { j = JSON.parse(lines[i]); } catch { continue; }
    const c = j.message && j.message.content;
    if (j.type === "user") {
      const isToolResult = Array.isArray(c) && c.every((x) => x.type === "tool_result");
      if (!isToolResult) break;
      continue;
    }
    if (j.type !== "assistant" || !Array.isArray(c)) continue;
    for (const x of c) {
      if (x.type === "text" && x.text) texts.push(x.text);
      // 「次の一歩」の箱（まとめ・質問・ボタン）もユーザーが読む
      if (x.type === "tool_use" && /wrap_up$/.test(x.name || "") && x.input) {
        texts.push([x.input.recap, x.input.ask, ...(x.input.actions || []).map((a) => a.label)].filter(Boolean).join("\n"));
      }
    }
  }
  const all = texts.join("\n");
  const prose = all
    .replace(/```[\s\S]*?```/g, " ")       // コードのかたまり
    .replace(/`[^`\n]*`/g, " ")            // `…` の中
    .replace(/\]\([^)]*\)/g, "]")          // リンクの行き先
    .replace(/https?:\/\/\S+/g, " ")       // URL
    .replace(/[A-Za-z]:[\\/][^\s）)」]*/g, " ") // C:\… のようなファイルの場所
    .replace(/[\w.-]+\/[\w./-]+/g, " ");   // docs/17_… のようなファイルの場所
  const jp = (prose.match(/[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/g) || []).length;
  const en = (prose.match(/[A-Za-z]/g) || []).length;
  if (en < 80) process.exit(0); // 英語が少しだけなら、気にしない
  const ratio = jp / (jp + en);
  if (ratio >= 0.3) process.exit(0);

  process.stdout.write(JSON.stringify({
    decision: "block",
    reason: `返事が英語になっています（日本語の字 ${jp}、英語の字 ${en}）。CLAUDE.md のいちばん上の決まりのとおり、いま書いた返事と「次の一歩」の箱を、同じ中身のまま日本語で書き直してください。コード、コマンド、ファイルの名前、英語の原文の引用は英語のままでよいです。`,
  }));
});
