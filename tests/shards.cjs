// 音のかけらを確かめる（CI）。
// - 8つの世界のどれにも、歩いて行ける所に5つある
// - 拾うと数が増え、読み込み直しても残る。5つそろうと「曲を聴く」になる
// 使い方: node shards.cjs <配る直下のフォルダ>
const { chromium } = require('playwright');
const { spawn } = require('child_process');

const root = process.argv[2] || '.';
const PORT = 8768;
const WORLDS = { harbor: '96843', desert: 'desert-1', reef: 'reef-1', snow: 'snow-1', sky: 'sky-1', forest: 'forest-1', mirror: 'mirror-1', green: 'green-1' };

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
  // 描画は軽い段で行う（ここで見るのは配置と記録だけ）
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
  const open = async (hash) => {
    await page.goto(`http://127.0.0.1:${PORT}/?dev&shards=${Date.now()}#${hash}`, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForFunction(() => window.__dev, null, { timeout: 60_000 });
  };
  const label = () => page.evaluate(() => document.querySelector('#b-shard .sh-n').textContent);

  for (const [k, hash] of Object.entries(WORLDS)) {
    await open(hash);
    const r = await page.evaluate(() => {
      const I = window.__dev.info(), S = window.__dev.shards();
      return S.map(({ p }) => { const c = I.clamp(p[0], p[2]); return Math.hypot(c[0] - p[0], c[1] - p[2]); });
    });
    check(r.length === 5 && r.every((d) => d < 0.5), `${k}: 歩ける所に5つある（${r.length}個）`);
  }
  await open(WORLDS.harbor);
  await page.evaluate(() => [0, 1].forEach((i) => window.__dev.takeShard(i)));
  check(await label() === '音のかけら 2／5', '拾うと数が増える');
  await open(WORLDS.harbor);
  check(await label() === '音のかけら 2／5', '読み込み直しても残っている');
  await page.evaluate(() => [2, 3, 4].forEach((i) => window.__dev.takeShard(i)));
  check(await label() === '曲を聴く', '5つそろうと曲を聴ける');
  // 記録の読み込み: 正しくない番号は数えず、見えているかけらにもすぐ反映する
  await open(WORLDS.snow);
  const load = async (shards) => {
    await page.setInputFiles('#f-import', { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'まぼろし線', v: 1, shards })) });
    await page.waitForTimeout(800);
  };
  await load({ snow: [0.1, 0.2, '3', 9, -1] });
  check(await label() === '音のかけら 0／5', '読み込みで、正しくない番号は数えない');
  await load({ snow: [0, 1, 1] });
  // 遅い機械では読み込みに時間がかかるので、数字が変わるまで待つ
  await page.waitForFunction(() => document.querySelector('#b-shard .sh-n').textContent === '音のかけら 2／5', null, { timeout: 10_000 }).catch(() => {});
  check(await label() === '音のかけら 2／5' && await page.evaluate(() => window.__dev.shards().filter((s) => !s.on).length) === 2, '読み込んだ記録が、見えているかけらにも反映される');
  // 保存できない端末でも、その場では5つ集められる
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('full'); }; [2, 3, 4].forEach((i) => window.__dev.takeShard(i)); });
  check(await label() === '曲を聴く', '保存できなくても、開いているあいだは集められる');
  const told = await page.waitForFunction(() => document.getElementById('toast').textContent.includes('保存できない'), null, { timeout: 30_000 }).then(() => true, () => false);
  check(told, '5つ目の保存に失敗したことも知らせる');
  check(errors.length === 0, `ページのエラーが無い${errors.length ? ': ' + errors.join(' / ') : ''}`);
  await browser.close();
  return fails.length ? 1 : 0;
}
