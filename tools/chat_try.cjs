// 別の人が作った言い方の一覧（JSON: [{text, want}]）を通して、外れたものを出す。使い方: node tools/chat_try.cjs 一覧.json
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const D = new Function(fs.readFileSync(path.join(root, "data.js"), "utf8") + ";return {DRUGS,PREPARING,FACTS,KINDS,DISEASES};")();
const brain = require(path.join(root, "chat_brain.js"))(D, require(path.join(root, "chat_words.js")));
const OK = {
  drug: (a) => a.type === "drug" || a.type === "choose",
  // 粉ミルクは、薬の名前があっても「混ぜないでください」と答えるのが正しい
  mix: (a) => a.type === "mix" || a.type === "choose" || a.type === "milk",
  food_only: (a) => (a.type === "guide" && a.why === "food") || a.type === "milk" || a.type === "water" || a.type === "jelly",
  howto: (a) => a.type === "howto" || (a.type === "guide" && a.why === "taste"),
  pro: (a) => a.type === "pro" && !a.urgent,
  urgent: (a) => a.type === "pro" && a.urgent,
  disease: (a) => a.type === "disease" || a.type === "kind",
  kind: (a) => a.type === "kind" || a.type === "kampo",
  nonpowder: (a) => a.type === "nonpowder",
  // 「準備中」の薬の名前は、準備中と出るのが正しい
  other: (a) => a.type === "guide" || a.type === "say" || a.type === "notfound" || a.type === "preparing",
};
const list = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const by = {};
let bad = 0;
for (const { text, want } of list) {
  // 「→」でつないだ文は、同じ会話として続けて入れる
  const state = { last: null, waiting: "", age: null };
  let a;
  for (const part of text.split("→")) a = brain.reply(part, state);
  by[want] = by[want] || [0, 0];
  by[want][1]++;
  if (OK[want] && OK[want](a)) { by[want][0]++; continue; }
  bad++;
  const show = { type: a.type, why: a.why, urgent: a.urgent, key: a.key, names: a.names, word: a.word, drug: a.i === undefined ? undefined : D.DRUGS[a.i].name, hits: a.hits && a.hits.map((h) => D.DRUGS[h.i].name), confirm: a.confirm };
  console.log("NG [" + want + "] " + text + "  => " + JSON.stringify(show));
}
console.log(Object.entries(by).map(([k, v]) => k + " " + v[0] + "/" + v[1]).join("  "));
console.log(list.length + " 個のうち、" + (list.length - bad) + " 個が、ねらいどおり。");
