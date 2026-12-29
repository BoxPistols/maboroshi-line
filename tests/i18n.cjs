// 言葉の切り替えを確かめる（CI）。
// - 何も選んでいなければ英語で始まり、画面に日本語が残っていない（言語ボタンの「日本語」は除く）
// - 主なパネルを開いても日本語が残っていない
// - 日本語に切り替えると日本語になり、読み込み直しても日本語のまま。英語に戻せる
// - 選んでいなければ、端末の言語が日本語か端末の時刻が日本のとき日本語で始まる
// 使い方: node i18n.cjs <配る直下のフォルダ>
// ボタンは JavaScript から押す（ソフトウェア描画では描画が重く、Playwright の click が待ちきれないため）
const { chromium } = require('playwright');
const { spawn } = require('child_process');

const root = process.argv[2] || '.';
const PORT = 8766;
const JP = /[぀-ヿ一-鿿]/;
const ALLOW = new Set(['日本語', '日本語で表示する', 'Language / 言語']);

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

/** 画面に見えている文字と、読み上げ用の属性から、日本語を集める */
function leftovers(page) {
  return page.evaluate(([allow]) => {
    const jp = /[぀-ヿ一-鿿]/, out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const e = n.parentElement, t = n.nodeValue.trim();
      if (!e || e.closest('#devp,script,style') || !t || allow.includes(t)) continue;
      if (jp.test(t) && e.offsetParent !== null) out.push(t.slice(0, 60));
    }
    for (const e of document.querySelectorAll('[aria-label],[title],[placeholder]')) {
      if (e.closest('#devp')) continue;
      for (const a of ['aria-label', 'title', 'placeholder']) {
        const v = e.getAttribute(a);
        if (v && jp.test(v) && !allow.includes(v)) out.push(`@${a}: ${v.slice(0, 50)}`);
      }
    }
    return [...new Set(out)];
  }, [[...ALLOW]]);
}

async function run() {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-US' });
  await ctx.addInitScript(() => { try { localStorage.setItem('town.tour', 'done'); localStorage.setItem('town.start', '0'); } catch (e) {} });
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
  const open = async (hash) => { await page.goto(`http://127.0.0.1:${PORT}/?i18n=${Date.now()}#${hash}`, { waitUntil: 'load', timeout: 60_000 }); await page.waitForFunction(() => document.body.classList.contains('ready'), null, { timeout: 120_000 }); await page.waitForTimeout(1500); };
  const press = (id) => page.evaluate((id) => document.getElementById(id).click(), id);
  const lang = () => page.evaluate(() => document.documentElement.lang);
  const check = (ok, msg) => { if (!ok) fails.push(msg); console.log(`${ok ? '✓' : '✘'} ${msg}`); };

  // 初めての人には起動画面で音の有無を聞く。その画面にも日本語が残らない
  await page.addInitScript(() => { if (location.search.includes('first')) localStorage.removeItem('town.start'); });
  await page.goto(`http://127.0.0.1:${PORT}/?first=${Date.now()}#snow-1`, { waitUntil: 'load', timeout: 60_000 });
  await page.waitForFunction(() => !document.getElementById('bt-b').hidden, null, { timeout: 120_000 });
  let first = await leftovers(page);
  check(first.length === 0, `起動画面に日本語が残っていない${first.length ? ': ' + first.join(' / ') : ''}`);
  await press('bt-off'); await page.waitForTimeout(800);
  check(await page.evaluate(() => document.body.classList.contains('entered') && localStorage.getItem('town.start') === '0'), '「音なしで始める」で町に入り、次から聞かない');

  await open('snow-1');
  check(await lang() === 'en', '英語の端末では英語で始まる');
  let left = await leftovers(page);
  check(left.length === 0, `英語の画面に日本語が残っていない${left.length ? ': ' + left.join(' / ') : ''}`);
  for (const id of ['b-menu', 'b-tune', 'b-help', 'b-bag', 'b-new', 'b-standby']) {
    await press(id); await page.waitForTimeout(1200);
    left = await leftovers(page);
    check(left.length === 0, `${id} を開いても日本語が残っていない${left.length ? ': ' + left.join(' / ') : ''}`);
    await press(id); await page.waitForTimeout(600);
  }
  await press('b-lang'); await page.waitForTimeout(1200);
  check(await lang() === 'ja', '「日本語」で日本語になる');
  check(await page.evaluate(() => document.getElementById('b-tune').textContent) === '設定', '日本語のとき、ボタンが日本語');
  await open('reef-1');
  check(await lang() === 'ja', '読み込み直しても日本語のまま');
  await page.evaluate(() => document.querySelector('#seg-lang [data-l="en"]').click()); await page.waitForTimeout(1200);
  check(await lang() === 'en', '設定の「Language / 言語」で英語に戻せる');
  {
    // 重い描画が2つ同時に動くと読み込みが終わらないので、先のページを閉じてから開く
    await page.close();
    const jctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });
    await jctx.addInitScript(() => { try { localStorage.setItem('town.tour', 'done'); localStorage.setItem('town.start', '0'); } catch (e) {} });
    const jp = await jctx.newPage();
    jp.on('pageerror', (e) => errors.push(e.message));
    if (process.env.CDN_DIR) {
      const fs = require('fs');
      await jp.route('https://cdn.jsdelivr.net/npm/three@**', (r) => {
        const f = process.env.CDN_DIR + new URL(r.request().url()).pathname.replace('/npm', '');
        return fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }) : r.continue();
      });
    }
    await jp.goto(`http://127.0.0.1:${PORT}/?i18nja=${Date.now()}#harbor-1`, { waitUntil: 'domcontentloaded', timeout: 60_000 }); await jp.waitForTimeout(3000);
    check(await jp.evaluate(() => document.documentElement.lang) === 'ja', '日本語の端末では、選ばなくても日本語で始まる');
    await jctx.close();
    // 言語が英語でも、端末の時刻が日本なら日本語で始まる
    const tctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', timezoneId: 'Asia/Tokyo' });
    await tctx.addInitScript(() => { try { localStorage.setItem('town.tour', 'done'); localStorage.setItem('town.start', '0'); } catch (e) {} });
    const tp = await tctx.newPage();
    tp.on('pageerror', (e) => errors.push(e.message));
    if (process.env.CDN_DIR) {
      const fs = require('fs');
      await tp.route('https://cdn.jsdelivr.net/npm/three@**', (r) => {
        const f = process.env.CDN_DIR + new URL(r.request().url()).pathname.replace('/npm', '');
        return fs.existsSync(f) ? r.fulfill({ path: f, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }) : r.continue();
      });
    }
    await tp.goto(`http://127.0.0.1:${PORT}/?i18ntz=${Date.now()}#harbor-1`, { waitUntil: 'domcontentloaded', timeout: 60_000 }); await tp.waitForTimeout(3000);
    check(await tp.evaluate(() => document.documentElement.lang) === 'ja', '端末の時刻が日本なら、英語の端末でも日本語で始まる');
    await tctx.close();
  }
  check(errors.length === 0, `ページのエラーなし${errors.length ? ': ' + errors.join(' / ') : ''}`);
  await browser.close();
  return fails.length || errors.length ? 1 : 0;
}
