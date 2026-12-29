// 歩いて行ける新しい場所を確かめる（CI）。
// - 港の沖の東屋、浮島の大きな木の島、海底の見晴らし台に立てる
// - 着いた所からそこまでの道筋（way）が、歩ける範囲からはみ出さず、床の高さが急に変わらない
// 使い方: node places.cjs <配る直下のフォルダ>
const { chromium } = require('playwright');
const { spawn } = require('child_process');

const root = process.argv[2] || '.';
const PORT = 8769;
// floor: そこに立ったときの目の高さ（範囲）
const PLACES = [
  { name: '港の沖の東屋', hash: '96843', at: [-12, 87], eye: [4.3, 4.5] },
  { name: '浮島の大きな木の島', hash: 'sky-1', at: [22, 81], eye: [8, 10] },
  { name: '海底の見晴らし台', hash: 'reef-1', at: [36, 100], eye: [18, 24] },
];

(async () => {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', root], { stdio: 'ignore' });
  try { await waitForServer(`http://127.0.0.1:${PORT}/`); process.exitCode = await run(); } finally { server.kill(); }
})();

async function waitForServer(url, ms = 15_000) {
  const end = Date.now() + ms;
  for (;;) {
    try { await fetch(url, { signal: AbortSignal.timeout(2000) }); return; } catch (e) {
      if (Date.now() > end) throw new Error(`配信が始まりませんでした: ${url}`);
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}

async function run() {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, locale: 'ja-JP' });
  await ctx.addInitScript(() => localStorage.setItem('town.settings', JSON.stringify({ qual: 'light' })));
  const page = await ctx.newPage();
  const errors = [], fails = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (process.env.CDN_DIR) {
    const fs = require('fs');
    await page.route('https://cdn.jsdelivr.net/npm/three@**', (r) => {
      const f = process.env.CDN_DIR + new URL(r.request().url()).pathname.replace('/npm', '');
      return fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }) : r.continue();
    });
  }
  const check = (ok, msg) => { if (!ok) fails.push(msg); console.log(`${ok ? '✓' : '✘'} ${msg}`); };
  // 起動を待つ。ページのエラーか、画面の「表示できません」の知らせが出たら、待ち切らずに理由を出して終える
  const ready = async () => {
    const end = Date.now() + 120_000;
    while (Date.now() < end) {
      const s = await page.evaluate(() => { const f = document.getElementById('fail'); return { ok: !!window.__dev && document.body.classList.contains('ready'), fail: f && !f.hidden ? f.textContent : '' }; });
      const why = [...errors, s.fail].filter(Boolean).join(' / ');
      if (why) { check(false, `起動できませんでした: ${why}`); return false; }
      if (s.ok) return true;
      await page.waitForTimeout(250);
    }
    const at = await page.evaluate(() => document.getElementById('bt-s')?.textContent);
    check(false, `120秒待っても起動が終わりませんでした（起動画面の表示: ${at}）`);
    return false;
  };
  for (const P of PLACES) {
    await page.goto(`http://127.0.0.1:${PORT}/?dev&places=${Date.now()}#${P.hash}`, { waitUntil: 'load', timeout: 60_000 });
    if (!await ready()) { await browser.close(); return 1; }
    const r = await page.evaluate((at) => {
      const I = window.__dev.info(), off = (x, z) => { const c = I.clamp(x, z); return Math.hypot(c[0] - x, c[1] - z); };
      const trace = (from, to) => {
        const pts = [from, ...(I.way(from, to) || []), to];
        let out = 0, step = 0, prev = I.eye(...from);
        for (let i = 0; i < pts.length - 1; i++) for (let k = 1; k <= 60; k++) {
          const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k / 60, z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k / 60, e = I.eye(x, z);
          out = Math.max(out, off(x, z)); step = Math.max(step, Math.abs(e - prev)); prev = e;
        }
        return { out, step };
      };
      const home = [I.cam[0], I.cam[2]];
      return { stand: off(...at), eye: I.eye(...at), go: trace(home, at), back: trace(at, home) };
    }, P.at);
    check(r.stand < 0.01 && r.eye >= P.eye[0] && r.eye <= P.eye[1], `${P.name}: 立てる（目の高さ ${r.eye.toFixed(1)}）`);
    for (const [k, t] of [['行き', r.go], ['帰り', r.back]]) check(t.out < 0.6 && t.step < 1.3, `${P.name}: ${k}の道が範囲の中（はみ出し ${t.out.toFixed(2)}、段差 ${t.step.toFixed(2)}）`);
  }
  // 見回したあとに行き先を選んでも、景色が一回りせず、近いほうの向きへ回って歩き出す
  await page.goto(`http://127.0.0.1:${PORT}/?dev&turn=${Date.now()}#harbor-1`, { waitUntil: 'load', timeout: 60_000 });
  if (!await ready()) { await browser.close(); return 1; }
  const { turned, moved } = await page.evaluate(() => new Promise((done) => {
    const D = window.__dev, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    D.turn(5.5);
    const h = D.heading(), from = D.walker.car.clone();
    D.goTo(D.walker.car.x + Math.sin(h) * 8, D.walker.car.z + Math.cos(h) * 8);
    let prev = h, sum = 0;
    const t0 = performance.now(), tick = () => {
      const n = D.heading(); sum += Math.abs(wrap(n - prev)); prev = n;
      // CI の描画は遅く、4秒では数コマしか進まない。向きを変え終えて歩き出すまで（1.5m進むまで）見る
      const moved = D.walker.car.distanceTo(from), ms = performance.now() - t0;
      if ((moved < 1.5 || ms < 4000) && ms < 60_000) requestAnimationFrame(tick); else done({ turned: sum * 180 / Math.PI, moved });
    };
    requestAnimationFrame(tick);
  }));
  check(moved > 0.5, `見回したあとに行き先を選ぶと、歩き出す（${moved.toFixed(1)}m）`);
  check(turned < 60, `見回したあとに歩き出しても、景色が一回りしない（回った角度 ${turned.toFixed(0)}度）`);
  check(errors.length === 0, `ページのエラーが無い${errors.length ? `: ${errors.join(' / ')}` : ''}`);
  await browser.close();
  return fails.length ? 1 : 0;
}
