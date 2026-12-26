// 薬価リスト（xlsx を展開したもの）を、行の配列の JSON にする。使い方: node rows.cjs <展開したフォルダ> <出力.json>
const fs=require("fs"),[,,dir,out]=process.argv;
const dec=s=>s.replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(+n)).replace(/&amp;/g,"&");
const ss=[];const sx=fs.readFileSync(dir+"/xl/sharedStrings.xml","utf8");
for(const m of sx.matchAll(/<si>([\s\S]*?)<\/si>/g)){let t="";const body=m[1].replace(/<rPh[\s\S]*?<\/rPh>/g,"");for(const k of body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g))t+=k[1];ss.push(dec(t));}
const sh=fs.readFileSync(dir+"/xl/worksheets/sheet1.xml","utf8");const rows=[];
const col=r=>{let n=0;for(const ch of r.replace(/\d+/,""))n=n*26+ch.charCodeAt(0)-64;return n-1;};
for(const rm of sh.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)){const row=[];
  for(const c of rm[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){const i=col(c[1]);let v="";if(c[3]){const t=/t="(\w+)"/.exec(c[2]);const vm=/<v>([\s\S]*?)<\/v>/.exec(c[3]);const im=/<t[^>]*>([\s\S]*?)<\/t>/.exec(c[3]);if(t&&t[1]==="s"&&vm)v=ss[+vm[1]];else if(im)v=dec(im[1]);else if(vm)v=dec(vm[1]);}row[i]=v;}
  rows.push(Array.from(row,x=>x??""));}
fs.writeFileSync(out,JSON.stringify(rows));console.log("行",rows.length,"文字列",ss.length);
