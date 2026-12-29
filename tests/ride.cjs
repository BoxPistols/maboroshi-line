// 汽車の乗り方を確かめる（CI）。
// - 「汽車を早める」を押したら、汽車がすぐ来て乗れる（通過の汽車を待たない）
// - 出発してすぐに「汽車を降りる」を押すと、乗った駅のホームに戻る（同じ世界のまま）
// - 車窓の途中で「汽車を降りる」を押すと、次の世界の駅に着く
// 使い方: node ride.cjs <配る直下のフォルダ>
// ボタンは JavaScript から押す（ソフトウェア描画では描画が重く、Playwright の click が待ちきれないため）
const { chromium } = require('playwright');
const { spawn } = require('child_process');

const root = process.argv[2] || '.';
const PORT = 8767;

(async () => {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', root], { stdio: 'ignore' });
  let code = 1;
  try {
    await waitForServer(`http://127.0.0.1:${PORT}/`);
    code = await run();
  } finally {
    server.kill();
  }
  process.exitCode = code;
})();

async function waitForServer(url, ms = 15_000) {
  const end = Date.now() + ms;
  for (;;) {
    try { await fetch(url); return; } catch (e) {
      if (Date.now() > end) throw new Error(`配信が始まりませんでした: ${url}`);
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}

async function run() {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  // 汽車は実際の時刻で動く。CI のソフトウェア描画では1コマが1秒を超えることがあり、待ち時間に描画の遅さが混ざるので、軽い画質で見る
  await ctx.addInitScript(() => { try { localStorage.setItem('town.tour', 'done'); localStorage.setItem('town.settings', JSON.stringify({ qual: 'light' })); } catch (e) {} });
  // 場面ごとに、コマの数・いちばん長い間隔・そのうちスクリプトが使った時間を数える（失敗が描画の遅さのせいかを見分けるため）
  await ctx.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window), F = window.__frames = {};
    let last = performance.now(), at = 0;
    window.requestAnimationFrame = (cb) => raf((t) => {
      const n = performance.now(), P = window.__dev && window.__dev.trip && window.__dev.trip(), k = P ? P.ph : 'none', o = F[k] || (F[k] = { n: 0, gap: 0, js: 0 });
      if (t !== at) { at = t; o.n++; o.gap = Math.max(o.gap, n - last); last = n; }
      cb(t); o.js = Math.max(o.js, performance.now() - n);
    });
  });
  const page = await ctx.newPage();
  const errors = [], fails = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('  pageerror: ' + e.message + (e.stack ? '\n' + e.stack.split('\n').slice(0, 4).join('\n') : '')); });
  if (process.env.CDN_DIR) {
    const fs = require('fs');
    await page.route('https://cdn.jsdelivr.net/npm/three@**', (r) => {
      const f = process.env.CDN_DIR + new URL(r.request().url()).pathname.replace('/npm', '');
      return fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }) : r.continue();
    });
  }
  page.on('console', (m) => { if (m.type() === 'error') console.log('  console.error: ' + m.text().slice(0, 300)); });
  const check = (ok, msg) => { if (!ok) fails.push(msg); console.log(`${ok ? '✓' : '✘'} ${msg}`); };
  const trip = () => page.evaluate(() => window.__dev && window.__dev.trip());
  const kind = () => page.evaluate(() => window.__dev && window.__dev.kind());
  const offShown = () => page.evaluate(() => document.getElementById('getoff').classList.contains('on'));
  const frames = async () => console.log('  場面ごとのコマ（数・最長の間隔・うちスクリプト）: ' + await page.evaluate(() => { const F = window.__frames, s = Object.entries(F).map(([k, o]) => `${k} ${o.n}/${(o.gap / 1000).toFixed(1)}秒/${(o.js / 1000).toFixed(1)}秒`).join('、'); Object.keys(F).forEach((k) => delete F[k]); return s; }));
  /** 条件がそろうまで待つ。そろわなければ null */
  const until = async (fn, ms) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await page.waitForTimeout(250); } };
  /** ホームへ歩き、切符を選んで、「汽車を早める」を押す。押してから乗るまでの秒数を返す */
  const boardFast = async (to) => {
    await page.evaluate(() => document.querySelector('#devp [data-a="plat"]').click());
    check(!!(await until(async () => (await trip())?.ph === 'choose', 120_000)), `ホームで切符を選ぶ場面になる（${to}）`);
    await page.evaluate((to) => document.querySelector(`#tickets .tk[data-to="${to}"]`).click(), to);
    check(!!(await until(async () => (await trip())?.ph === 'wait', 10_000)), '汽車を待つ場面になる');
    // CI の描画は遅く、待つ場面の字幕（と「汽車を早める」）は次のコマで出る。出るまで待つ
    await until(() => page.evaluate(() => !!document.querySelector('#tripcap .tc-skip')), 15_000);
    await frames();
    const t0 = Date.now();
    const pressed = await page.evaluate(() => { const b = document.querySelector('#tripcap .tc-skip'); if (b) b.click(); return !!b; });
    if (!pressed) {
      const st = await page.evaluate(() => ({ trip: window.__dev.trip(), cap: document.getElementById('tripcap').outerHTML.slice(0, 300) }));
      await page.waitForTimeout(1500);
      st.trip2 = await trip();
      console.log('  「汽車を早める」が見つからない: ' + JSON.stringify(st));
      check(false, '待つあいだ「汽車を早める」が出ている');
      return null;
    }
    const ok = await until(async () => (await trip())?.ph === 'board', 20_000);
    const sec = (Date.now() - t0) / 1000;
    // 描画が止まっていたぶんは、汽車の待ち時間ではないので引く
    const stall = await page.evaluate(() => Math.max(0, ...['wait', 'board'].map((k) => (window.__frames[k] || { gap: 0 }).gap)) / 1000);
    await frames();
    console.log(`  乗るまで ${sec.toFixed(1)}秒、うちいちばん長い1コマ ${stall.toFixed(1)}秒`);
    return ok ? sec - stall : null;
  };

  await page.goto(`http://127.0.0.1:${PORT}/?dev&ride=${Date.now()}#harbor-1`, { waitUntil: 'load', timeout: 60_000 });
  await page.waitForFunction(() => window.__dev && document.body.classList.contains('ready'), null, { timeout: 120_000 });
  await page.waitForTimeout(1000);

  // 1. 早めると、すぐ乗れる。出発してすぐ降りると、元のホームへ
  let sec = await boardFast('snow');
  check(sec !== null && sec < 10, `「汽車を早める」から乗るまで10秒以内（描画が止まったぶんを除いて ${sec === null ? '乗れず' : sec.toFixed(1) + '秒'}）`);
  check(!!(await until(offShown, 5_000)), '乗ると「汽車を降りる」が出る');
  await until(async () => (await trip())?.ph === 'dep', 30_000);
  // 押した直後にボタンが消える＝降りる操作を受け付けた（何もしない場合とふつうの到着を見分ける）
  check(await page.evaluate(() => { const b = document.getElementById('getoff'); b.click(); return !b.classList.contains('on'); }), '「汽車を降りる」を押すと受け付ける');
  check(!!(await until(async () => (await trip()) === null, 90_000)), '出発してすぐ降りると、旅が終わる');
  await frames();
  check(await kind() === 'harbor', '出発してすぐ降りると、乗った駅（港町）に戻る');
  check(!(await offShown()), '降りたら「汽車を降りる」は消える');

  // 2. 車窓の途中で降りると、次の世界の駅に着く
  await page.waitForTimeout(3000);
  sec = await boardFast('snow');
  check(sec !== null, '二度目も乗れる');
  check(!!(await until(async () => (await trip())?.ph === 'jour', 90_000)), '車窓の場面になる');
  // 押した直後にボタンが消える＝降りる操作を受け付けた（何もしない場合とふつうの到着を見分ける）
  check(await page.evaluate(() => { const b = document.getElementById('getoff'); b.click(); return !b.classList.contains('on'); }), '「汽車を降りる」を押すと受け付ける');
  // 次の世界を組み立てるぶん、CI では時間がかかる
  const t1 = Date.now();
  const ended = !!(await until(async () => (await trip()) === null, 90_000));
  await frames();
  if (!ended) console.log('  まだ旅の途中: ' + JSON.stringify(await trip()));
  check(ended, `車窓の途中で降りると、旅が終わる（${((Date.now() - t1) / 1000).toFixed(1)}秒）`);
  check(await kind() === 'snow', '車窓の途中で降りると、次の世界（雪原の駅）に着く');

  check(errors.length === 0, `ページのエラーなし${errors.length ? ': ' + errors.join(' / ') : ''}`);
  await browser.close();
  return fails.length || errors.length ? 1 : 0;
}
