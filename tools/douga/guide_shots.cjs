// チャットの使い方の動画（cfg/chat-guide.json）にのせる、チャットの画面の写真を撮る。手順は docs/28
// 使い方: node tools/douga/guide_shots.cjs
// try_chat.html を Chrome（画面なし）で開き、下の PLAN の順に言葉を入れて、場面ごとに work/cg_*.png に残す。
// 画面は本物のページそのまま（中身を作りかえない）。チャットの答えが変わったら、撮り直す
const http = require("http"), fs = require("fs"), path = require("path"), { spawn } = require("child_process");
const dir = __dirname, root = path.join(dir, "..", ".."), work = path.join(dir, "work");
fs.mkdirSync(work, { recursive: true });

// 画面の大きさ（スマホの幅 375。高さは、動画の中の枠（640×1024）と同じ形にする）
const W = 375, H = 600;
// open: ページを開き直す / type: 入力欄に入れる / send: 送る / tap: その言葉のボタンを押す / top: 最後に送った言葉を上に寄せる / scroll: 下へ送る（px）/ shot: 写真の名前
const PLAN = [
  { open: 1 }, { shot: "cg_1" },
  { type: "クラリス" }, { shot: "cg_2a" }, { send: 1 }, { top: 1 }, { shot: "cg_2b" }, { scroll: 230 }, { shot: "cg_2c" },
  { type: "ヨーグルトは？" }, { shot: "cg_3a" }, { send: 1 }, { top: 1 }, { shot: "cg_3b" },
  { open: 1 },
  { type: "薬が苦い" }, { shot: "cg_4a" }, { send: 1 }, { top: 1 }, { shot: "cg_4b" },
  { tap: "飲ませ方を見る" }, { top: 1 }, { shot: "cg_5a" },
  { type: "2歳" }, { shot: "cg_5b" }, { send: 1 }, { top: 1 }, { shot: "cg_5c" }, { scroll: 230 }, { shot: "cg_5d" },
];

const CHROME = process.env.CHROME || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => fs.existsSync(p));
if (!CHROME) { console.log("Chrome が見つかりません。CHROME=Chromeの場所 をつけて動かしてください"); process.exit(1); }

// ページを動かすのに要るものだけを出す
const OK = ["try_chat.html", "data.js", "chat_words.js", "chat_brain.js", "img"];
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".jpg": "image/jpeg" };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split("?")[0]).replace(/^\/+/, "");
  const fp = path.join(root, u);
  if (!OK.includes(u.split("/")[0]) || !fp.startsWith(root)) { r.writeHead(404); r.end(); return; }
  fs.readFile(fp, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "Content-Type": TYPES[path.extname(fp)] || "application/octet-stream" }); r.end(d); });
});
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
let chrome;
const stop = (code) => { try { chrome && chrome.kill(); } catch (e) {} srv.close(); process.exit(code); };
setTimeout(() => { console.log("時間切れ（2分）"); stop(1); }, 120000);

srv.listen(0, async () => {
  try {
    const port = srv.address().port, dbg = 9300 + Math.floor(Math.random() * 400);
    chrome = spawn(CHROME, ["--headless=new", "--hide-scrollbars", "--remote-debugging-port=" + dbg, "--user-data-dir=" + path.join(work, ".chrome-guide"), "about:blank"], { stdio: "ignore" });
    let page;
    for (let i = 0; i < 40 && !page; i++) {
      await sleep(250);
      page = await fetch(`http://127.0.0.1:${dbg}/json/list`).then((r) => r.json()).then((l) => l.find((x) => x.type === "page")).catch(() => null);
    }
    if (!page) throw new Error("Chrome につながりませんでした");
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, ng) => { ws.onopen = ok; ws.onerror = () => ng(new Error("Chrome につながりませんでした")); });
    let id = 0; const wait = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
    const cdp = (method, params = {}) => new Promise((ok, ng) => { const i = ++id; wait.set(i, (m) => (m.error ? ng(new Error(method + ": " + m.error.message)) : ok(m.result))); ws.send(JSON.stringify({ id: i, method, params })); });
    const js = async (expression) => {
      const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error("ページでエラー: " + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
      return r.result.value;
    };
    await cdp("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: true });
    const meta = { w: W, h: H, shots: {} }; let pageNo = 0;
    for (const s of PLAN) {
      if (s.open) {
        pageNo++;
        await cdp("Page.navigate", { url: `http://localhost:${port}/try_chat.html` });
        for (let i = 0; i < 40; i++) { await sleep(250); if (await js("document.readyState === 'complete' && !!document.querySelector('#log > *')").catch(() => false)) break; }
        await js("Promise.all([document.fonts.load(\"500 17px 'Zen Maru Gothic'\"), document.fonts.load(\"700 17px 'Zen Maru Gothic'\")]).then(() => document.fonts.ready).then(() => true)");
      }
      if (s.type) await js(`(() => { const t = document.getElementById("t"); t.value = ${JSON.stringify(s.type)}; return true; })()`);
      if (s.send) await js(`(() => { document.getElementById("f").requestSubmit(); return true; })()`);
      if (s.tap) {
        const hit = await js(`(() => { const b = [...document.querySelectorAll("#log button")].reverse().find((x) => x.textContent.trim() === ${JSON.stringify(s.tap)}); if (b) b.click(); return !!b; })()`);
        if (!hit) throw new Error("ボタンが見つかりません: " + s.tap);
      }
      // 最後に自分が送った言葉が、画面の上のほうに来るように寄せる（答えの頭が切れないように）
      if (s.top) await js(`(() => { const log = document.getElementById("log"); const me = [...log.querySelectorAll(".me")].pop(); if (me) log.scrollTop += me.getBoundingClientRect().top - log.getBoundingClientRect().top - 10; return true; })()`);
      if (s.scroll) await js(`(() => { document.getElementById("log").scrollTop += ${Number(s.scroll)}; return true; })()`);
      if (s.shot) {
        await sleep(350);
        const { data } = await cdp("Page.captureScreenshot", { format: "png" });
        fs.writeFileSync(path.join(work, s.shot + ".png"), Buffer.from(data, "base64"));
        const text = await js(`[...document.querySelectorAll("#log > *")].slice(-3).map((x) => x.className + ": " + x.innerText.replace(/\\n+/g, " / ").slice(0, 80)).join("\\n")`);
        // 動画でなめらかに送るために、やりとりの所の場所と、どこまで送ったかを残す
        const m = await js(`(() => { const l = document.getElementById("log"), r = l.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, st: l.scrollTop }; })()`);
        meta.log = { top: m.top, bottom: m.bottom }; meta.shots[s.shot] = { page: pageNo, st: m.st };
        console.log("--- " + s.shot + "（入力欄: " + (await js(`document.getElementById("t").value`)) + "）\n" + text);
      }
    }
    fs.writeFileSync(path.join(work, "cg_meta.json"), JSON.stringify(meta, null, 1));
    console.log("できました: tools/douga/work/cg_*.png と cg_meta.json");
    stop(0);
  } catch (e) { console.log("失敗: " + (e && e.message || e)); stop(1); }
});
