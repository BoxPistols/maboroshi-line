// 画面を開いて、ページのエラーが出ないことを確かめる（CIの煙テスト）。
// 使い方: node smoke.cjs <配る直下のフォルダ> <開くパス>...
// 3DはWebGLが要るので、ヘッドレスでもソフトウェア描画（SwiftShader）で動かす
const { chromium } = require('playwright');
const { spawn } = require('child_process');

const [root, ...paths] = process.argv.slice(2);
const PORT = 8765;
// ソフトウェア描画のときだけ出る、動作に関係のない警告
const IGNORE = [/GPU stall due to ReadPixels/, /Automatic fallback to software WebGL/];

(async () => {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', root], { stdio: 'ignore' });
  try {
    await waitForServer(`http://127.0.0.1:${PORT}/`);
    process.exitCode = await run(paths);
  } finally {
    server.kill();
  }
})();

/** 配信が応答するまで待つ（決め打ちの待ち時間にしない） */
async function waitForServer(url, ms = 15_000) {
  const end = Date.now() + ms;
  for (;;) {
    // 応答しないまま止まらないよう、1回の問い合わせは2秒で打ち切る
    try { await fetch(url, { signal: AbortSignal.timeout(2000) }); return; } catch (e) {
      if (Date.now() > end) throw new Error(`配信が始まりませんでした: ${url}`);
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}

async function run(paths) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  let failed = 0;
  for (const path of paths) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const errors = [];
    // CDNに届かない環境（手元の検証）では、CDN_DIR に置いた three を代わりに返す
    if (process.env.CDN_DIR) {
      const fs = require('fs');
      await page.route('https://cdn.jsdelivr.net/npm/three@**', (r) => {
        const f = process.env.CDN_DIR + new URL(r.request().url()).pathname.replace('/npm', '');
        return fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }) : r.continue();
      });
    }
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      const t = m.text();
      if ((m.type() === 'error' || (m.type() === 'warning' && /Error/.test(t))) && !IGNORE.some((re) => re.test(t))) errors.push(`${m.type()}: ${t}`);
    });
    // 読み込むたびに問い合わせを変える（#の後ろだけを変えても読み込み直されない）
    const sep = path.includes('?') ? '&' : '?';
    const [p, hash = ''] = path.split('#');
    const url = `http://127.0.0.1:${PORT}/${p}${sep}smoke=${Date.now()}${hash ? '#' + hash : ''}`;
    try {
      await page.goto(url, { waitUntil: 'load', timeout: 60_000 });
      // 起動画面が終わり、景色が出るまで待つ。そのあと数コマ動かして、描いているあいだのエラーも拾う
      await page.waitForFunction(() => document.body.classList.contains('ready'), null, { timeout: 120_000 });
      await page.waitForTimeout(2500);
    } catch (e) {
      errors.push(`goto: ${e.message}`);
    }
    if (errors.length) { failed++; console.log(`✘ ${path}\n  ${errors.join('\n  ')}`); }
    else console.log(`✓ ${path}`);
    await context.close();
  }
  await browser.close();
  return failed ? 1 : 0;
}
