// 薬価リスト（内用薬）から、液の薬と粉の薬を成分ごとに突き合わせて、docs/37 と docs/kona_eki_taiou.json を作る。
// 使い方: node tools/yakka/rows.cjs <xlsx を展開したフォルダ> rows.json → node tools/yakka/taiou.cjs rows.json
// 形は、薬価基準収載医薬品コードの8けた目で分ける: A〜E 散・細粒・顆粒・末、R ドライシロップ（ここまでを「粉」）、Q シロップ（ゼリーは別）、S 内用液・エリキシル（Q と S を「液」）、F〜L 錠、M〜P カプセル、T・X その他（原末、生薬、精製水など。数えない）
const fs=require("fs"),path=require("path");const r=JSON.parse(fs.readFileSync(process.argv[2],"utf8")).slice(1);
const root=path.join(__dirname,"..","..");
const cls=x=>{const L=x[1][7],n=x[7];if(L==="Q")return /ゼリー/.test(n)?"ゼリー":"液";if(L==="S")return "液";if("ABCDER".includes(L))return "粉";if("FGHJKL".includes(L))return "錠";if("MNP".includes(L))return "カプセル";return "その他";};
const g=new Map();
for(const x of r){if(!g.has(x[2]))g.set(x[2],{seibun:x[2],rows:[]});g.get(x[2]).rows.push({code:x[1],kikaku:x[3],name:x[7],maker:x[8],senpatsu:x[10],kouhatsu:x[9],keika:x[13],cls:cls(x)});}
const all=[...g.values()],has=(o,c)=>o.rows.some(y=>y.cls===c);
const EXCLUDE=new Set(["カンゾウエキス"]); // コードは S だが、単位が g のエキス（液ではない）
const liq=all.filter(o=>has(o,"液")&&!EXCLUDE.has(o.seibun));
const names=(o,c)=>{const m=new Map();for(const y of o.rows.filter(y=>y.cls===c)){if(!m.has(y.name))m.set(y.name,y.keika);}return [...m].map(([n,k])=>n+(k?"（経過措置 "+k+"）":""));};
const live=(o,c)=>o.rows.some(y=>y.cls===c&&!y.keika);
const other=o=>[...new Set(o.rows.map(y=>y.cls).filter(c=>!["液","粉"].includes(c)))].join("・")||"—";
const syrup=o=>o.rows.some(y=>y.cls==="液"&&/シロップ/.test(y.name));
const both=liq.filter(o=>has(o,"粉")),only=liq.filter(o=>!has(o,"粉"));
const syr=liq.filter(syrup);
const out={source:{title:"薬価基準収載品目リスト（内用薬）",tekiyou:"令和8年12月15日適用",url:"https://www.mhlw.go.jp/topics/2026/04/xls/tp20261215-01_01.xlsx",page:"https://www.mhlw.go.jp/topics/2026/04/tp20260401-01.html",sha256:"848694b2ece5ab8a5b8466b16a6eddfef3bdb6e3056dd52e45d05cdd03cb1598",rows:r.length,got:"2026-12-26"},
  items:liq.map(o=>({seibun:o.seibun,codes:[...new Set(o.rows.map(y=>y.code.slice(0,7)))],eki:o.rows.filter(y=>y.cls==="液"),kona:o.rows.filter(y=>y.cls==="粉"),hoka:other(o)}))};
fs.writeFileSync(path.join(root,"docs","kona_eki_taiou.json"),JSON.stringify(out,null,1)+"\n");
const esc=s=>s.replace(/\|/g,"／");
const row=(o,i)=>`| ${i+1} | ${esc(o.seibun)} | ${names(o,"液").map(esc).join("<br>")} | ${names(o,"粉").map(esc).join("<br>")||"—"} | ${other(o)} |`;
const md=`# 液の薬（シロップなど）と粉の薬の対応表（2026-12-26）

シロップが苦手な子の親に「同じ成分で、粉の薬もある」と伝えるための元の記録。のちにサイトに入れる（ユーザーの指示「粉と液剤の対応表つくるので、正確に記録して」「親のニーズありそう」）。
機械で読む形は docs/kona_eki_taiou.json（製品ごとのコード、規格、会社、経過措置まで入っている）。作り直すときは tools/yakka。

## 出どころ

- 厚生労働省「薬価基準収載品目リスト及び後発医薬品に関する情報について」の内用薬の Excel（令和8年12月15日適用）。2026-12-26 に取った
  - 案内のページ: https://www.mhlw.go.jp/topics/2026/04/tp20260401-01.html
  - ファイル: https://www.mhlw.go.jp/topics/2026/04/xls/tp20261215-01_01.xlsx （更新のたびに名前が変わり、前の版は開けなくなる。案内のページから今の版をたどる）
  - 確かめ: 見出しを除いて ${r.length} 行（Excel の行の数と同じ）。SHA-256 は 848694b2…cb1598（全部は json にある）
- ファイルはリポジトリに入れない（国のページから取り直せる）

## やり方

- 成分は、リストの「成分名」が同じものを1つにまとめた（${all.length} 成分）
- 形は、薬価基準収載医薬品コードの8けた目で分けた。**液** = Q（シロップ。ゼリーは別にした）と S（内用液、エリキシル、内服液、懸濁液）。**粉** = A〜E（散、細粒、顆粒、末）と R（ドライシロップ、シロップ用）
- 分け方が品名と合うかを確かめた: Q は全部「シロップ」か「ゼリー」（ジメチコンの内用液3つだけが Q）、R は全部ドライシロップ・シロップ用（ほかに粉末1つと、とかして使う顆粒1つ）、名前にシロップ・内用液・エリキシルがあるのに Q・S・R でないものは単シロップだけ
- 数えなかったもの: コードが X・T のもの（原末、生薬、精製水、単シロップ、チンキなど、調剤の材料）。カンゾウエキス（コードは S だが、単位が g のエキス）

## 数

| | 成分の数 |
|---|---|
| 液の薬がある | ${liq.length} |
| 　うち、粉の薬もある | ${both.length}（${Math.round(both.length/liq.length*100)}%） |
| 　　うち、粉が経過措置（もうすぐリストから外れる）だけ | ${both.filter(o=>!live(o,"粉")).length}（${both.filter(o=>!live(o,"粉")).map(o=>o.seibun).join("、")}） |
| 　うち、粉の薬がない | ${only.length} |
| 品名に「シロップ」がつく液がある | ${syr.length} |
| 　うち、粉の薬もある | ${syr.filter(o=>has(o,"粉")).length}（${Math.round(syr.filter(o=>has(o,"粉")).length/syr.length*100)}%） |

- 液の薬には、大人の薬（精神科の内用液、痛み止めの麻薬、検査の前に飲む薬、経腸栄養剤など）がたくさん入っている。子どもによく出る薬だけの数は、まだ数えていない（どれが「子どもによく出る」かは、薬剤師が決める。NDB の処方の数で選ぶ手もある。docs/23）
- 液がすべて経過措置の成分: ${liq.filter(o=>!live(o,"液")).map(o=>o.seibun).join("、")}

## 弱いところ・気をつけること（サイトに出す前に）

- **「粉がある」は「変えられる」ではない**。同じ成分でも、液と粉で、使える病気、年齢、1回の量の決め方がちがうことがある。変えるかどうかは医師が決める。サイトは医療上の判断をしないので、出すのは「この薬には粉もあります。苦手なときは、医師・薬剤師に相談できます」まで（CLAUDE.md の「守ること」、docs/11 の「次にやること」の 4）
- このリストは「保険で使える製品がある」ことだけを示す。その薬局に置いてあるか、今つくられているか（出荷の調整、販売の中止）は分からない
- 一般名の名前の行（会社名がない行。例「Ｌ－カルボシステイン５％シロップ」）は、いくつかの会社の製品をまとめた行。製品の数は数えられない
- 成分名が完全に同じものだけを組にした。配合の薬は、単独の薬と組にしていない（下の「近い薬」）
- 粉が苦い薬もある。粉に変えれば飲める、とは言えない

### 近い薬（成分名がちがうので、組にしなかった）

- メジコン配合シロップ（デキストロメトルファン臭化水素酸塩水和物・クレゾールスルホン酸カリウム） ←→ メジコン散１０％、デキストロメトルファン臭化水素酸塩細粒１０％「ツルハラ」（デキストロメトルファンだけ）
- セレスタミン配合シロップ（ベタメタゾン・ｄ－クロルフェニラミンマレイン酸塩） ←→ リンデロン散、ポララミン散・ドライシロップ（それぞれ単独）
- ラヴィクティ内用液（フェニル酪酸グリセロール） ←→ ブフェニール顆粒（フェニル酪酸ナトリウム）

## 表1: 液があり、粉もある（${both.length} 成分。リストの順）

| | 成分名 | 液 | 粉 | ほかの形 |
|---|---|---|---|---|
${both.map(row).join("\n")}

## 表2: 液はあるが、粉がない（${only.length} 成分。リストの順）

| | 成分名 | 液 | 粉 | ほかの形 |
|---|---|---|---|---|
${only.map(row).join("\n")}

## ゼリーの薬がある成分（参考）

${all.filter(o=>has(o,"ゼリー")).map(o=>"- "+o.seibun+": "+names(o,"ゼリー").join("、")).join("\n")}
`;
fs.writeFileSync(path.join(root,"docs","37_kona_eki_taiouhyou.md"),md.replace(/\n/g,"\r\n"));
console.log("成分",all.length,"液",liq.length,"粉もある",both.length,"粉なし",only.length,"シロップ",syr.length,"うち粉あり",syr.filter(o=>has(o,"粉")).length);
